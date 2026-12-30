"""Literature review task orchestration API routes.

Assignee Task (Issue BE-01 / BE-03):
- POST /: Submit new research prompt and launch pipeline with input guardrails.
- GET /{review_id}: Fetch current review status and structured report.
- POST /{review_id}/approve: Submit human user approved paper selections.
- GET /: List previous literature review sessions for the History Drawer.
"""

import asyncio
import inspect
import logging
import time
import uuid
from typing import Annotated, Any, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import RedirectResponse, Response
from langgraph.types import Command
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.orchestrator import build_literature_review_graph
from app.api.deps import get_current_user_optional
from app.core.config import settings
from app.core.guardrails import enforce_query_guardrail
from app.core.rate_limit import RateLimiter
from app.core.security import decode_access_token
from app.db.session import AsyncSessionLocal, get_db
from app.models.log import ReviewLog
from app.models.paper import Paper
from app.models.review import LiteratureReview, ReviewStatus
from app.models.user import User
from app.schemas.audit import ReviewAuditTimelineResponse, ReviewLogItem
from app.schemas.chat import ChatRequest, ChatResponse
from app.schemas.graph import CitationGraphResponse
from app.services.audit_service import AuditService
from app.services.auth_service import AuthService
from app.services.chat_service import generate_rag_chat_response
from app.services.export_service import (
    check_report_pdf_exists_in_s3,
    compile_literature_review_pdf,
    generate_presigned_download_url,
    upload_report_pdf_to_s3,
)
from app.services.graph_service import CitationGraphService, GraphSizeLimitExceeded
from app.services.redis_service import publish_review_event
from app.services.vector_service import similarity_search

logger = logging.getLogger(__name__)

router = APIRouter()
# BE-14: Redis-backed rate limiters
create_review_rate_limiter = RateLimiter(
    times=5,
    seconds=600,
    key_prefix="rate_limit:review_create",
)

chat_review_rate_limiter = RateLimiter(
    times=20,
    seconds=60,
    key_prefix="rate_limit:review_chat",
)

# The graph that was paused must be the same one that gets resumed,
# because its in-memory checkpointer holds the saved state.
graph = build_literature_review_graph()


def _check_review_access(review: Any, current_user: Optional[User]) -> None:
    """Verify that the current user has permission to view or modify this review.

    Reviews with a specific user_id can only be accessed by that user.
    Unassigned/legacy reviews (user_id is None) remain accessible for backwards compatibility.
    """
    review_user_id = getattr(review, "user_id", None)
    if isinstance(review_user_id, int):
        current_uid = getattr(current_user, "id", None) if current_user else None
        if current_uid != review_user_id:
            raise HTTPException(
                status_code=403,
                detail="You do not have permission to access this review.",
            )


AUDIT_WRITE_TIMEOUT_SECONDS = 5.0


async def _safe_publish_review_event(review_id: int | str, event_data: dict[str, Any]) -> None:
    """Publish a real-time Redis review event without letting Redis outages break execution."""
    try:
        await publish_review_event(review_id, event_data)
    except Exception as exc:
        logger.debug("Could not publish event to Redis for review %s: %s", review_id, exc)


async def _safe_record_audit_event(
    review_id: int | str | None,
    agent_name: str,
    status: str,
    message: str,
    payload: Optional[dict[str, Any]] = None,
) -> None:
    """Safely persist audit log entry into Neon DB with a bounded timeout."""
    if not isinstance(review_id, int) or isinstance(review_id, bool):
        return

    async def _write() -> None:
        async with AsyncSessionLocal() as session:
            await AuditService.record_review_event(
                session,
                review_id=review_id,
                agent_name=agent_name,
                status=status,
                message=message,
                payload=payload,
            )

    try:
        await asyncio.wait_for(_write(), timeout=AUDIT_WRITE_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        logger.warning(
            "Timed out after %.1fs persisting audit log for review %s [%s]",
            AUDIT_WRITE_TIMEOUT_SECONDS,
            review_id,
            agent_name,
        )
    except Exception as exc:
        logger.debug(
            "Failed to persist audit log for review %s [%s]: %s",
            review_id,
            agent_name,
            exc,
        )


class ReviewCreateRequest(BaseModel):
    """Schema for initiating a new literature review task."""

    query: str
    citation_format: str = "APA"
    max_papers: int = 20


class ReviewApprovalRequest(BaseModel):
    """Schema for submitting human-selected approved paper IDs."""

    user_decision: str = "continue"
    approved_paper_ids: list[str] = Field(default_factory=list)


async def _run_initial_graph(
    review_id: int | str,
    query: str,
    citation_format: str = "APA",
    max_papers: int = 10,
) -> None:
    """Execute stages 1-3 of the LangGraph pipeline until human interrupt."""
    numeric_id = (
        review_id
        if isinstance(review_id, int) and not isinstance(review_id, bool)
        else (int(review_id) if str(review_id).isdigit() else None)
    )
    initial_state: dict[str, Any] = {
        "user_query": query,
        "review_id": review_id,
        "max_papers": max_papers,
        "search_queries": [],
        "discovered_papers": [],
        "screened_papers": [],
        "approved_papers": [],
    }
    config = {"configurable": {"thread_id": str(review_id)}}

    await _safe_publish_review_event(
        review_id,
        {
            "event": "stage_update",
            "stage": "QUERY_EXPANSION",
            "status": "running",
            "message": "Analyzing research query and classifying domains...",
            "review_id": str(review_id),
        },
    )

    if numeric_id is not None:
        await _safe_record_audit_event(
            review_id=numeric_id,
            agent_name="query_expansion",
            status="started",
            message="Analyzing research query and classifying domains...",
            payload={"query": query},
        )

    t_stage_start = time.perf_counter()

    try:
        async for update in graph.astream(initial_state, config=config, stream_mode="updates"):
            if not isinstance(update, dict):
                continue

            if "query_expansion" in update:
                node_out = update["query_expansion"]
                sub_queries = node_out.get("search_queries", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.PAPER_DISCOVERY.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status update error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="query_expansion",
                        status="completed",
                        message=f"Expanded into {len(sub_queries)} academic queries",
                        payload={
                            "sub_queries": sub_queries,
                            "queries_count": len(sub_queries),
                            "duration_s": duration_s,
                        },
                    )

                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "stage_completed",
                        "stage": "QUERY_EXPANSION",
                        "status": "completed",
                        "message": f"Expanded into {len(sub_queries)} academic queries",
                        "data": {"sub_queries": sub_queries, "queries": sub_queries},
                        "review_id": str(review_id),
                    },
                )
                t_stage_start = time.perf_counter()
                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "stage_update",
                        "stage": "PAPER_DISCOVERY",
                        "status": "running",
                        "message": "Querying arXiv, PubMed, and academic repositories...",
                        "review_id": str(review_id),
                    },
                )
                if numeric_id is not None:
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="paper_discovery",
                        status="started",
                        message="Querying arXiv, PubMed, and academic repositories...",
                        payload={"queries_count": len(sub_queries)},
                    )

            elif "paper_discovery" in update:
                node_out = update["paper_discovery"]
                discovered = node_out.get("discovered_papers", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                sources: dict[str, int] = {}
                for p in discovered:
                    src = (p.get("source") or "arxiv").lower()
                    sources[src] = sources.get(src, 0) + 1

                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.SCREENING.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status update error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="paper_discovery",
                        status="completed",
                        message=f"Discovered {len(discovered)} candidate papers",
                        payload={
                            "total_count": len(discovered),
                            "arxiv_count": sources.get("arxiv", 0),
                            "pubmed_count": sources.get("pubmed", 0),
                            "by_source": sources,
                            "duration_s": duration_s,
                        },
                    )

                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "stage_completed",
                        "stage": "PAPER_DISCOVERY",
                        "status": "completed",
                        "message": f"Discovered {len(discovered)} candidate papers",
                        "data": {"total_count": len(discovered), "count": len(discovered)},
                        "review_id": str(review_id),
                    },
                )
                t_stage_start = time.perf_counter()
                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "stage_update",
                        "stage": "SCREENING",
                        "status": "running",
                        "message": "Screening candidate papers against relevance criteria...",
                        "review_id": str(review_id),
                    },
                )
                if numeric_id is not None:
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="screening",
                        status="started",
                        message="Screening candidate papers against relevance criteria...",
                        payload={"candidates_count": len(discovered)},
                    )

            elif "screening" in update:
                node_out = update["screening"]
                screened = node_out.get("screened_papers", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                scores = [
                    p.get("relevance_score")
                    for p in screened
                    if p.get("relevance_score") is not None
                ]
                atomic_audit_committed = False

                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.AWAITING_USER_INPUT.value
                            paper_pairs = []
                            for p in screened:
                                paper_obj = Paper(
                                    title=p.get("title") or "Untitled Paper",
                                    authors=p.get("authors"),
                                    abstract=p.get("abstract"),
                                    published_year=p.get("published_year") or p.get("year"),
                                    arxiv_id=p.get("arxiv_id"),
                                    doi=p.get("doi"),
                                    pubmed_id=p.get("pubmed_id"),
                                    pdf_url=p.get("pdf_url"),
                                    source=p.get("source") or "arxiv",
                                    relevance_score=float(p.get("relevance_score") or 0.0),
                                    is_approved=False,
                                    review_id=numeric_id,
                                )
                                session.add(paper_obj)
                                paper_pairs.append((p, paper_obj))
                            if rev is not None:
                                session.add(
                                    ReviewLog(
                                        review_id=numeric_id,
                                        agent_name="screening",
                                        status="completed",
                                        message=f"Screened {len(screened)} relevant papers",
                                        payload={
                                            "screened_count": len(screened),
                                            "passed_count": len(screened),
                                            "relevance_scores": scores,
                                            "duration_s": duration_s,
                                        },
                                    )
                                )
                                session.add(
                                    ReviewLog(
                                        review_id=numeric_id,
                                        agent_name="human_interrupt",
                                        status="paused",
                                        message="Awaiting human-in-the-loop candidate paper selection",
                                        payload={"candidate_count": len(screened)},
                                    )
                                )
                            await session.commit()
                            if rev is not None:
                                atomic_audit_committed = True
                            for p, paper_obj in paper_pairs:
                                if getattr(paper_obj, "id", None) is not None:
                                    p["id"] = str(paper_obj.id)
                                    p["paper_id"] = str(paper_obj.id)
                    except Exception as db_exc:
                        logger.debug("DB paper persistence error: %s", db_exc)

                    if not atomic_audit_committed:
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="screening",
                            status="completed",
                            message=f"Screened {len(screened)} relevant papers",
                            payload={
                                "screened_count": len(screened),
                                "passed_count": len(screened),
                                "relevance_scores": scores,
                                "duration_s": duration_s,
                            },
                        )
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="human_interrupt",
                            status="paused",
                            message="Awaiting human-in-the-loop candidate paper selection",
                            payload={"candidate_count": len(screened)},
                        )

                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "stage_completed",
                        "stage": "SCREENING",
                        "status": "completed",
                        "message": f"Screened {len(screened)} relevant papers",
                        "data": {"screened_papers": screened, "total_screened": len(screened)},
                        "review_id": str(review_id),
                    },
                )
                await _safe_publish_review_event(
                    review_id,
                    {
                        "event": "awaiting_user_input",
                        "stage": "AWAITING_USER_INPUT",
                        "status": "paused",
                        "message": "Awaiting human-in-the-loop candidate paper selection",
                        "data": {"screened_papers": screened, "total_screened": len(screened)},
                        "review_id": str(review_id),
                    },
                )

    except Exception as exc:
        logger.error(
            "Error executing initial graph for review %s: %s", review_id, exc, exc_info=True
        )
        if numeric_id is not None:
            try:
                async with AsyncSessionLocal() as session:
                    rev = await session.get(LiteratureReview, numeric_id)
                    if rev:
                        rev.status = ReviewStatus.FAILED.value
                        await session.commit()
            except Exception:
                pass
            await _safe_record_audit_event(
                review_id=numeric_id,
                agent_name="orchestrator",
                status="failed",
                message=f"Initial pipeline execution error: {str(exc)}",
                payload={"error": str(exc)},
            )
        await _safe_publish_review_event(
            review_id,
            {
                "event": "stage_failed",
                "stage": "FAILED",
                "status": "failed",
                "message": f"Initial pipeline execution error: {str(exc)}",
                "review_id": str(review_id),
            },
        )


async def _resume_graph(review_id: str, resume_value: dict[str, Any] | None) -> None:
    """Resume the paused LangGraph thread belonging to this review."""
    config = {"configurable": {"thread_id": str(review_id)}}
    numeric_id = int(review_id) if str(review_id).isdigit() else None
    t_stage_start = time.perf_counter()
    try:
        snapshot = await graph.aget_state(config)
        if not snapshot.next:
            logger.warning("No paused graph found for review %s; nothing to resume.", review_id)
            return

        if resume_value is None:
            stream_input = None
        else:
            decision = resume_value.get("user_decision", "continue")
            submitted_ids = resume_value.get("approved_paper_ids", [])
            if decision == "find_more":
                if numeric_id is not None:
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "QUERY_EXPANSION",
                            "status": "running",
                            "message": "Expanding search queries for additional papers...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="query_expansion",
                        status="started",
                        message="Expanding search queries for additional papers...",
                        payload={"decision": decision},
                    )
            else:
                if numeric_id is not None:
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "PDF_EXTRACTION",
                            "status": "running",
                            "message": "Extracting scientific section text from approved PDFs...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="pdf_extraction",
                        status="started",
                        message="Extracting scientific section text from approved PDFs...",
                        payload={
                            "submitted_count": len(submitted_ids),
                            "submitted_paper_ids": submitted_ids,
                        },
                    )
            stream_input = Command(resume=resume_value)

        async for update in graph.astream(stream_input, config=config, stream_mode="updates"):
            if not isinstance(update, dict):
                continue

            if "human_interrupt" in update:
                node_out = update["human_interrupt"]
                approved = node_out.get("approved_papers", [])
                decision = node_out.get("user_decision", "continue")
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="human_interrupt",
                        status="completed",
                        message=(
                            f"Human review completed with decision: {decision} "
                            f"({len(approved)} papers approved)"
                        ),
                        payload={
                            "decision": decision,
                            "user_approvals": len(approved),
                            "approved_count": len(approved),
                            "duration_s": duration_s,
                        },
                    )
                t_stage_start = time.perf_counter()

            if "query_expansion" in update:
                node_out = update["query_expansion"]
                sub_queries = node_out.get("search_queries", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.PAPER_DISCOVERY.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="query_expansion",
                        status="completed",
                        message=f"Expanded into {len(sub_queries)} academic queries",
                        payload={
                            "sub_queries": sub_queries,
                            "queries_count": len(sub_queries),
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "QUERY_EXPANSION",
                            "status": "completed",
                            "message": f"Expanded into {len(sub_queries)} academic queries",
                            "data": {"sub_queries": sub_queries, "queries": sub_queries},
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "PAPER_DISCOVERY",
                            "status": "running",
                            "message": "Querying arXiv, PubMed, and academic repositories...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="paper_discovery",
                        status="started",
                        message="Querying arXiv, PubMed, and academic repositories...",
                        payload={"queries_count": len(sub_queries)},
                    )

            elif "paper_discovery" in update:
                node_out = update["paper_discovery"]
                discovered = node_out.get("discovered_papers", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.SCREENING.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    sources: dict[str, int] = {}
                    for p in discovered:
                        src = (p.get("source") or "arxiv").lower()
                        sources[src] = sources.get(src, 0) + 1

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="paper_discovery",
                        status="completed",
                        message=f"Discovered {len(discovered)} candidate papers",
                        payload={
                            "total_count": len(discovered),
                            "arxiv_count": sources.get("arxiv", 0),
                            "pubmed_count": sources.get("pubmed", 0),
                            "by_source": sources,
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "PAPER_DISCOVERY",
                            "status": "completed",
                            "message": f"Discovered {len(discovered)} candidate papers",
                            "data": {
                                "total_count": len(discovered),
                                "count": len(discovered),
                            },
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "SCREENING",
                            "status": "running",
                            "message": "Screening candidate papers against relevance criteria...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="screening",
                        status="started",
                        message="Screening candidate papers against relevance criteria...",
                        payload={"candidates_count": len(discovered)},
                    )

            elif "screening" in update:
                node_out = update["screening"]
                screened = node_out.get("screened_papers", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                scores = [
                    p.get("relevance_score")
                    for p in screened
                    if p.get("relevance_score") is not None
                ]
                atomic_audit_committed = False
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.AWAITING_USER_INPUT.value

                            paper_pairs = []
                            for paper_data in screened:
                                paper_obj = Paper(
                                    title=paper_data.get("title") or "Untitled Paper",
                                    authors=paper_data.get("authors"),
                                    abstract=paper_data.get("abstract"),
                                    published_year=paper_data.get("published_year")
                                    or paper_data.get("year"),
                                    arxiv_id=paper_data.get("arxiv_id"),
                                    doi=paper_data.get("doi"),
                                    pubmed_id=paper_data.get("pubmed_id"),
                                    pdf_url=paper_data.get("pdf_url"),
                                    source=paper_data.get("source") or "arxiv",
                                    relevance_score=float(paper_data.get("relevance_score") or 0.0),
                                    is_approved=False,
                                    review_id=numeric_id,
                                )
                                session.add(paper_obj)
                                paper_pairs.append((paper_data, paper_obj))

                            if rev is not None:
                                session.add(
                                    ReviewLog(
                                        review_id=numeric_id,
                                        agent_name="screening",
                                        status="completed",
                                        message=f"Screened {len(screened)} relevant papers",
                                        payload={
                                            "screened_count": len(screened),
                                            "passed_count": len(screened),
                                            "relevance_scores": scores,
                                            "duration_s": duration_s,
                                        },
                                    )
                                )
                                session.add(
                                    ReviewLog(
                                        review_id=numeric_id,
                                        agent_name="human_interrupt",
                                        status="paused",
                                        message="Awaiting human-in-the-loop candidate paper selection",
                                        payload={"candidate_count": len(screened)},
                                    )
                                )

                            await session.commit()
                            if rev is not None:
                                atomic_audit_committed = True
                            for paper_data, paper_obj in paper_pairs:
                                if getattr(paper_obj, "id", None) is not None:
                                    paper_data["id"] = str(paper_obj.id)
                                    paper_data["paper_id"] = str(paper_obj.id)
                    except Exception as db_exc:
                        logger.debug("DB paper persistence error: %s", db_exc)
                        raise

                    if not atomic_audit_committed:
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="screening",
                            status="completed",
                            message=f"Screened {len(screened)} relevant papers",
                            payload={
                                "screened_count": len(screened),
                                "passed_count": len(screened),
                                "relevance_scores": scores,
                                "duration_s": duration_s,
                            },
                        )
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="human_interrupt",
                            status="paused",
                            message="Awaiting human-in-the-loop candidate paper selection",
                            payload={"candidate_count": len(screened)},
                        )

                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "SCREENING",
                            "status": "completed",
                            "message": f"Screened {len(screened)} relevant papers",
                            "data": {
                                "screened_papers": screened,
                                "total_screened": len(screened),
                            },
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "awaiting_user_input",
                            "stage": "AWAITING_USER_INPUT",
                            "status": "paused",
                            "message": "Awaiting human-in-the-loop candidate paper selection",
                            "data": {
                                "screened_papers": screened,
                                "total_screened": len(screened),
                            },
                            "review_id": str(review_id),
                        },
                    )

            if "pdf_extraction" in update:
                node_out = update["pdf_extraction"]
                pdf_contents = node_out.get("extracted_pdf_contents", {})
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.VECTOR_EMBEDDING.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    total_sections = sum(
                        len(secs) for secs in pdf_contents.values() if isinstance(secs, dict)
                    )

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="pdf_extraction",
                        status="completed",
                        message=f"Extracted scientific sections from {len(pdf_contents)} PDFs",
                        payload={
                            "cached_count": len(pdf_contents),
                            "downloaded_count": len(pdf_contents),
                            "pages_parsed": total_sections,
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "PDF_EXTRACTION",
                            "status": "completed",
                            "message": f"Extracted sections from {len(pdf_contents)} papers",
                            "data": {"pdf_count": len(pdf_contents), "count": len(pdf_contents)},
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "VECTOR_EMBEDDING",
                            "status": "running",
                            "message": "Generating 384D semantic embeddings and indexing in pgvector...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="vector_embedding",
                        status="started",
                        message="Generating 384D semantic embeddings and indexing in pgvector...",
                        payload={"pdf_count": len(pdf_contents)},
                    )

            elif "vector_embedding" in update:
                node_out = update["vector_embedding"]
                chunks_count = node_out.get("chunks_stored_count", 0)
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.GAP_ANALYSIS.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="vector_embedding",
                        status="completed",
                        message=f"Indexed {chunks_count} passages in pgvector",
                        payload={
                            "total_chunks": chunks_count,
                            "chunks_stored_count": chunks_count,
                            "embedding_dimensions": 384,
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "VECTOR_EMBEDDING",
                            "status": "completed",
                            "message": f"Indexed {chunks_count} passages in pgvector",
                            "data": {"chunks": chunks_count, "chunk_count": chunks_count},
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "GAP_ANALYSIS",
                            "status": "running",
                            "message": "Performing comparative methodology synthesis and literature gap analysis...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="gap_analysis",
                        status="started",
                        message="Performing comparative methodology synthesis and literature gap analysis...",
                        payload={"chunks_count": chunks_count},
                    )

            elif "gap_analysis" in update:
                node_out = update["gap_analysis"]
                gaps = node_out.get("research_gaps", [])
                methods = node_out.get("methodology_matrix", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.CITATION_VERIFICATION.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="gap_analysis",
                        status="completed",
                        message=f"Mapped methodology matrix ({len(methods)} methods) and {len(gaps)} research gaps",
                        payload={
                            "methodologies_identified": len(methods),
                            "open_gaps": len(gaps),
                            "research_gaps": gaps,
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "GAP_ANALYSIS",
                            "status": "completed",
                            "message": f"Mapped methodology matrix and {len(gaps)} research gaps",
                            "data": {"gaps": gaps, "gaps_count": len(gaps)},
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "CITATION_VERIFICATION",
                            "status": "running",
                            "message": "Verifying citation claims against source passages...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="citation_verification",
                        status="started",
                        message="Verifying citation claims against source passages...",
                        payload={"gaps_count": len(gaps)},
                    )

            elif "citation_verification" in update:
                node_out = update["citation_verification"]
                verified_refs = node_out.get("verified_references", [])
                rejected_claims = node_out.get("rejected_claims", [])
                has_hallucinations = node_out.get("has_hallucinations", False)
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.status = ReviewStatus.REPORT_SYNTHESIS.value
                                await session.commit()
                    except Exception as db_exc:
                        logger.debug("DB status error: %s", db_exc)

                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="citation_verification",
                        status="completed",
                        message=(
                            f"Verified {len(verified_refs)} citations against source chunks "
                            f"(Hallucinations: {has_hallucinations})"
                        ),
                        payload={
                            "fact_checked_claims": len(verified_refs) + len(rejected_claims),
                            "verified_claims": len(verified_refs),
                            "rejected_claims": len(rejected_claims),
                            "hallucination_status": has_hallucinations,
                            "has_hallucinations": has_hallucinations,
                            "duration_s": duration_s,
                        },
                    )
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_completed",
                            "stage": "CITATION_VERIFICATION",
                            "status": "completed",
                            "message": f"Verified {len(verified_refs)} citations against source chunks",
                            "data": {
                                "verified_claims": len(verified_refs),
                                "verified_count": len(verified_refs),
                            },
                            "review_id": str(review_id),
                        },
                    )
                    t_stage_start = time.perf_counter()
                    await _safe_publish_review_event(
                        numeric_id,
                        {
                            "event": "stage_update",
                            "stage": "REPORT_SYNTHESIS",
                            "status": "running",
                            "message": "Synthesizing comprehensive academic literature review report...",
                            "review_id": str(review_id),
                        },
                    )
                    await _safe_record_audit_event(
                        review_id=numeric_id,
                        agent_name="report_synthesis",
                        status="started",
                        message="Synthesizing comprehensive academic literature review report...",
                        payload={"verified_citations": len(verified_refs)},
                    )

            elif "report_synthesis" in update:
                node_out = update["report_synthesis"]
                synthesized = node_out.get("synthesized_review", {})
                thematic_clusters = synthesized.get("thematic_clusters", [])
                duration_s = round(time.perf_counter() - t_stage_start, 2)
                if numeric_id is not None:
                    report_saved = False
                    save_error: str | None = None
                    try:
                        async with AsyncSessionLocal() as session:
                            rev = await session.get(LiteratureReview, numeric_id)
                            if rev:
                                rev.synthesized_review = synthesized
                                rev.status = ReviewStatus.COMPLETED.value
                                await session.commit()
                                report_saved = True
                    except Exception as db_exc:
                        save_error = str(db_exc)
                        logger.debug("DB completion error: %s", db_exc)

                    if report_saved:
                        await _safe_publish_review_event(
                            numeric_id,
                            {
                                "event": "stage_completed",
                                "stage": "REPORT_SYNTHESIS",
                                "status": "completed",
                                "message": "Literature review report synthesized successfully",
                                "review_id": str(review_id),
                            },
                        )
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="report_synthesis",
                            status="completed",
                            message="Literature review report synthesized successfully",
                            payload={
                                "chapters_generated": len(thematic_clusters),
                                "tokens_consumed": synthesized.get("tokens_consumed") or 0,
                                "export_status": "ready",
                                "duration_s": duration_s,
                            },
                        )
                        await _safe_publish_review_event(
                            numeric_id,
                            {
                                "event": "completed",
                                "stage": "COMPLETED",
                                "status": "completed",
                                "message": "Literature review pipeline completed",
                                "review_id": str(review_id),
                            },
                        )
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="report_synthesis",
                            status="completed",
                            message="Literature review pipeline completed",
                            payload={"status": "completed"},
                        )
                    else:
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="report_synthesis",
                            status="completed",
                            message="Report synthesis finished, but persisting the report failed",
                            payload={
                                "chapters_generated": len(thematic_clusters),
                                "tokens_consumed": synthesized.get("tokens_consumed") or 0,
                                "export_status": "failed",
                                "save_error": save_error or "review_not_found",
                                "duration_s": duration_s,
                            },
                        )
                        await _safe_record_audit_event(
                            review_id=numeric_id,
                            agent_name="orchestrator",
                            status="failed",
                            message=(
                                "Failed to save synthesized report to database: "
                                f"{save_error or 'review record not found'}"
                            ),
                            payload={"error": save_error or "review_not_found"},
                        )
                        await _safe_publish_review_event(
                            numeric_id,
                            {
                                "event": "stage_failed",
                                "stage": "FAILED",
                                "status": "failed",
                                "message": (
                                    "Failed to save synthesized report: "
                                    f"{save_error or 'review record not found'}"
                                ),
                                "review_id": str(review_id),
                            },
                        )

    except Exception as exc:
        logger.error("Failed to resume graph for review %s: %s", review_id, exc, exc_info=True)
        if numeric_id is not None:
            failure_review = None
            try:
                async with AsyncSessionLocal() as session:
                    failure_review = await session.get(
                        LiteratureReview, numeric_id, with_for_update=True
                    )
                    if failure_review and failure_review.status not in {
                        ReviewStatus.COMPLETED.value,
                        ReviewStatus.AWAITING_USER_INPUT.value,
                    }:
                        failure_review.status = ReviewStatus.FAILED.value
                        await session.commit()
            except Exception:
                pass

            if failure_review and failure_review.status in {
                ReviewStatus.COMPLETED.value,
                ReviewStatus.AWAITING_USER_INPUT.value,
            }:
                return

            await _safe_record_audit_event(
                review_id=numeric_id,
                agent_name="orchestrator",
                status="failed",
                message=f"Pipeline execution failed: {str(exc)}",
                payload={"error": str(exc)},
            )
            await _safe_publish_review_event(
                numeric_id,
                {
                    "event": "stage_failed",
                    "stage": "FAILED",
                    "status": "failed",
                    "message": f"Pipeline execution failed: {str(exc)}",
                    "review_id": str(review_id),
                },
            )


async def _retry_failed_review(review_id: str) -> None:
    """Inspect the latest checkpoint and resume a review that is still failed."""
    config = {"configurable": {"thread_id": str(review_id)}}
    numeric_id = int(review_id) if str(review_id).isdigit() else None
    claimed = False

    try:
        snapshot = await graph.aget_state(config)
        next_nodes = snapshot.next if snapshot else ()

        if not next_nodes:
            logger.warning(
                "No resumable LangGraph checkpoint found for failed review %s.",
                review_id,
            )
            return

        resuming_node = next_nodes[0]

        if resuming_node == "human_interrupt":
            screened = []
            if snapshot and isinstance(snapshot.values, dict):
                screened = snapshot.values.get("screened_papers", []) or []

            if numeric_id is not None:
                async with AsyncSessionLocal() as session:
                    db_review = await session.get(
                        LiteratureReview, numeric_id, with_for_update=True
                    )
                    if not db_review or db_review.status != ReviewStatus.FAILED.value:
                        logger.info(
                            (
                                "Skipping retry for review %s because its status is "
                                "no longer failed."
                            ),
                            review_id,
                        )
                        return
                    db_review.status = ReviewStatus.AWAITING_USER_INPUT.value
                    session.add(
                        ReviewLog(
                            review_id=numeric_id,
                            agent_name="human_interrupt",
                            status="paused",
                            message="Awaiting human-in-the-loop candidate paper selection",
                            payload={"screened_count": len(screened)},
                        )
                    )
                    await session.commit()
                    claimed = True

                await _safe_publish_review_event(
                    numeric_id,
                    {
                        "event": "awaiting_user_input",
                        "stage": "AWAITING_USER_INPUT",
                        "status": "paused",
                        "message": "Awaiting human-in-the-loop candidate paper selection",
                        "data": {
                            "screened_papers": screened,
                            "total_screened": len(screened),
                        },
                        "review_id": str(review_id),
                    },
                )
            return

        if numeric_id is not None:
            async with AsyncSessionLocal() as session:
                db_review = await session.get(LiteratureReview, numeric_id, with_for_update=True)
                if not db_review or db_review.status != ReviewStatus.FAILED.value:
                    logger.info(
                        ("Skipping retry for review %s because its status is no longer failed."),
                        review_id,
                    )
                    return

                db_review.status = resuming_node
                await session.commit()
                claimed = True

            await _safe_record_audit_event(
                review_id=numeric_id,
                agent_name=resuming_node,
                status="started",
                message=f"Resuming literature review from {resuming_node.replace('_', ' ')}...",
                payload={"resuming_node": resuming_node},
            )
            await _safe_publish_review_event(
                numeric_id,
                {
                    "event": "stage_update",
                    "stage": resuming_node.upper(),
                    "status": "running",
                    "message": (
                        f"Resuming literature review from {resuming_node.replace('_', ' ')}..."
                    ),
                    "review_id": str(review_id),
                },
            )

        await _resume_graph(review_id, None)

    except Exception as exc:
        logger.exception("Failed to retry review %s: %s", review_id, exc)
        if claimed and numeric_id is not None:
            try:
                async with AsyncSessionLocal() as session:
                    db_review = await session.get(
                        LiteratureReview, numeric_id, with_for_update=True
                    )
                    if db_review and db_review.status not in {
                        ReviewStatus.COMPLETED.value,
                        ReviewStatus.AWAITING_USER_INPUT.value,
                    }:
                        db_review.status = ReviewStatus.FAILED.value
                        await session.commit()
            except Exception:
                pass

            await _safe_record_audit_event(
                review_id=numeric_id,
                agent_name="orchestrator",
                status="failed",
                message=f"Pipeline execution failed: {str(exc)}",
                payload={"error": str(exc)},
            )
            await _safe_publish_review_event(
                numeric_id,
                {
                    "event": "stage_failed",
                    "stage": "FAILED",
                    "status": "failed",
                    "message": f"Pipeline execution failed: {str(exc)}",
                    "review_id": str(review_id),
                },
            )
        elif not claimed and numeric_id is not None:
            verified_failed = False
            try:
                async with AsyncSessionLocal() as session:
                    db_review = await session.get(LiteratureReview, numeric_id)
                    if db_review and db_review.status == ReviewStatus.FAILED.value:
                        verified_failed = True
            except Exception:
                pass
            if verified_failed:
                await _safe_record_audit_event(
                    review_id=numeric_id,
                    agent_name="orchestrator",
                    status="failed",
                    message=f"Retry failed before claiming review: {str(exc)}",
                    payload={"error": str(exc)},
                )
                await _safe_publish_review_event(
                    numeric_id,
                    {
                        "event": "stage_failed",
                        "stage": "FAILED",
                        "status": "failed",
                        "message": f"Pipeline execution failed: {str(exc)}",
                        "review_id": str(review_id),
                    },
                )


@router.post("/", summary="Submit new literature review task")
@router.post("", include_in_schema=False)
async def create_review_task(
    request: ReviewCreateRequest | None = None,
    background_tasks: BackgroundTasks = None,
    db: Annotated[AsyncSession, Depends(get_db)] = None,
    _rate_limit: bool = Depends(create_review_rate_limiter),
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> dict[str, Any]:
    """Endpoint for triggering literature review pipeline with input guardrails."""
    if request is not None and request.query:
        enforce_query_guardrail(request.query)

    review_id_val: int | None = None
    if db is not None and request is not None and request.query:
        try:
            user_id_val = (
                current_user.id if (current_user and hasattr(current_user, "id")) else None
            )
            review = LiteratureReview(
                user_query=request.query,
                status=ReviewStatus.QUERY_EXPANSION.value,
                user_id=user_id_val,
            )
            add_res = db.add(review)
            if inspect.isawaitable(add_res):
                await add_res
            commit_res = db.commit()
            if inspect.isawaitable(commit_res):
                await commit_res
            refresh_res = getattr(db, "refresh", None)
            if refresh_res is not None:
                refresh_coro = refresh_res(review)
                if inspect.isawaitable(refresh_coro):
                    await refresh_coro
            raw_id = getattr(review, "id", None)
            if isinstance(raw_id, int) and not isinstance(raw_id, bool):
                review_id_val = raw_id
        except Exception as exc:
            logger.warning("Could not persist initial LiteratureReview record: %s", exc)

    assigned_id = review_id_val if review_id_val is not None else f"review-{uuid.uuid4().hex[:8]}"

    if request is not None and request.query:
        bg_id = review_id_val if review_id_val is not None else assigned_id
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(
                _run_initial_graph(
                    bg_id,
                    request.query,
                    request.citation_format,
                    request.max_papers,
                )
            )
        except RuntimeError:
            if background_tasks is not None:
                background_tasks.add_task(
                    _run_initial_graph,
                    bg_id,
                    request.query,
                    request.citation_format,
                    request.max_papers,
                )

    return {"status": "accepted", "review_id": assigned_id}


@router.get("/", summary="List past literature review sessions")
@router.get("", include_in_schema=False)
async def list_reviews(
    limit: int = 20,
    db: AsyncSession = Depends(get_db),  # noqa: B008
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> list[dict[str, Any]]:
    """Fetch past review sessions for the History Drawer."""
    try:
        stmt = select(LiteratureReview)
        if current_user and current_user.id is not None:
            stmt = stmt.where(LiteratureReview.user_id == current_user.id)
        else:
            stmt = stmt.where(LiteratureReview.user_id.is_(None))
        stmt = stmt.order_by(LiteratureReview.created_at.desc()).limit(limit)
        res = await db.execute(stmt)
        reviews = res.scalars().all()
        return [
            {
                "id": str(r.id),
                "query": r.user_query,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else "",
                "synthesized_review": r.synthesized_review,
            }
            for r in reviews
        ]
    except Exception as exc:
        logger.warning("Could not query past reviews: %s", exc)
        return []


@router.get("/{review_id}/export", summary="Download compiled literature review PDF")
async def export_review_pdf(
    review_id: str,
    token: Optional[str] = None,
    db: AsyncSession = Depends(get_db),  # noqa: B008
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> Any:
    """Generate or retrieve a compiled PDF export and redirect to a presigned S3 download URL.

    Returns 404 when the review does not exist, 403 when forbidden, 400 when it has not yet completed,
    and 302 redirect to the presigned S3 URL on success.
    """
    if not str(review_id).isdigit():
        raise HTTPException(status_code=404, detail="Review not found.")
    num_id = int(review_id)
    review = await db.get(LiteratureReview, num_id)
    if review is None:
        raise HTTPException(status_code=404, detail="Review not found.")

    if not current_user and token:
        payload = decode_access_token(token)
        if payload and "sub" in payload:
            try:
                user_id = int(payload["sub"])
                current_user = await AuthService.get_user_by_id(db, user_id)
            except Exception:
                pass

    _check_review_access(review, current_user)

    if review.status != "completed" or not review.synthesized_review:
        raise HTTPException(status_code=400, detail="Review is not yet completed.")

    if not settings.AWS_S3_BUCKET:
        pdf_bytes = compile_literature_review_pdf(
            synthesized_review=review.synthesized_review,
            review_id=num_id,
            user_query=review.user_query,
            created_at=review.created_at,
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="literature_review_{num_id}.pdf"'
            },
        )

    s3_key = f"exports/literature_review_{num_id}.pdf"
    exists = await check_report_pdf_exists_in_s3(s3_key)
    if not exists:
        pdf_bytes = compile_literature_review_pdf(
            synthesized_review=review.synthesized_review,
            review_id=num_id,
            user_query=review.user_query,
            created_at=review.created_at,
        )
        await upload_report_pdf_to_s3(pdf_bytes, num_id)

    presigned_url = generate_presigned_download_url(s3_key)
    return RedirectResponse(url=presigned_url, status_code=302)


@router.get("/{review_id}", summary="Get literature review status & report")
async def get_review_status(
    review_id: str,
    db: AsyncSession = Depends(get_db),  # noqa: B008
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> dict[str, Any]:
    """Endpoint for fetching review task status and report."""
    if str(review_id).isdigit():
        num_id = int(review_id)
        try:
            review = await db.get(LiteratureReview, num_id)
            if review is not None:
                _check_review_access(review, current_user)
                paper_stmt = select(Paper).where(Paper.review_id == num_id)
                res = await db.execute(paper_stmt)
                papers = res.scalars().all()
                return {
                    "review_id": str(review.id),
                    "id": str(review.id),
                    "query": review.user_query,
                    "user_query": review.user_query,
                    "status": review.status,
                    "synthesized_review": review.synthesized_review,
                    "screened_papers": [
                        {
                            "id": p.id,
                            "title": p.title,
                            "authors": p.authors,
                            "abstract": p.abstract,
                            "published_year": p.published_year,
                            "arxiv_id": p.arxiv_id,
                            "doi": p.doi,
                            "pubmed_id": p.pubmed_id,
                            "pdf_url": p.pdf_url,
                            "relevance_score": p.relevance_score,
                            "is_approved": p.is_approved,
                        }
                        for p in papers
                    ],
                    "created_at": review.created_at.isoformat() if review.created_at else None,
                }
        except HTTPException:
            raise
        except Exception as exc:
            logger.warning("Error fetching review %s from DB: %s", review_id, exc)

    return {
        "review_id": review_id,
        "id": review_id,
        "query": "Academic Research Topic",
        "user_query": "Academic Research Topic",
        "status": "user_approval_pending",
        "screened_papers": [],
    }


@router.post("/{review_id}/approve", summary="Human-in-the-loop paper approval")
async def approve_papers(
    review_id: str,
    request: ReviewApprovalRequest,
    background_tasks: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> dict[str, Any]:
    """Endpoint for receiving human-selected papers and resuming LangGraph execution."""
    if request.user_decision not in ("continue", "find_more"):
        raise HTTPException(status_code=400, detail="Invalid user_decision.")

    # Rule: never proceed to PDF extraction without at least 1 approved paper.
    if request.user_decision == "continue" and not request.approved_paper_ids:
        raise HTTPException(status_code=400, detail="Approve at least 1 paper.")

    approved_graph_ids: set[str] = set()
    if request.approved_paper_ids:
        approved_graph_ids.update(str(x).strip() for x in request.approved_paper_ids if x)

    # Move status on from 'awaiting_user_input' in the database and mark approved papers.
    num_id: int | None = None
    review: LiteratureReview | None = None
    approved_db_count = 0
    db_committed = False
    if str(review_id).isdigit():
        num_id = int(review_id)
        try:
            review = await db.get(LiteratureReview, num_id)
        except Exception as exc:
            logger.error("DB lookup failed during approval for review %s: %s", review_id, exc)
            raise HTTPException(
                status_code=503,
                detail="Unable to verify review ownership.",
            ) from exc

        if review is not None:
            _check_review_access(review, current_user)
            try:
                review.status = (
                    ReviewStatus.PDF_EXTRACTION.value
                    if request.user_decision == "continue"
                    else ReviewStatus.QUERY_EXPANSION.value
                )
                if request.user_decision == "continue":
                    paper_stmt = select(Paper).where(Paper.review_id == num_id)
                    res = await db.execute(paper_stmt)
                    db_papers = res.scalars().all()
                    approved_set = set()
                    for item in request.approved_paper_ids:
                        if item and str(item).strip():
                            val = str(item).strip().lower()
                            approved_set.add(val)
                            if "doi.org/" in val:
                                approved_set.add(val.split("doi.org/", 1)[-1].strip("/"))

                    for p in db_papers:
                        paper_identifiers = {
                            str(p.id),
                            p.arxiv_id or "",
                            p.doi or "",
                            str(p.pubmed_id or ""),
                            p.title or "",
                            p.pdf_url or "",
                        }
                        if p.doi:
                            clean_doi = (
                                str(p.doi)
                                .strip()
                                .lower()
                                .replace("https://doi.org/", "")
                                .replace("http://doi.org/", "")
                                .strip("/")
                            )
                            paper_identifiers.add(clean_doi)
                            paper_identifiers.add(f"https://doi.org/{clean_doi}")
                            paper_identifiers.add(f"http://doi.org/{clean_doi}")
                        clean_ids = {str(x).strip().lower() for x in paper_identifiers if x}
                        if bool(clean_ids & approved_set):
                            p.is_approved = True
                        elif not p.is_approved and p.title:
                            p_title_norm = p.title.strip().lower()
                            if any(
                                p_title_norm in app_id or app_id in p_title_norm
                                for app_id in approved_set
                                if len(app_id) > 10
                            ):
                                p.is_approved = True

                        if p.is_approved:
                            approved_db_count += 1
                            for ident in (
                                str(p.id),
                                p.title,
                                p.arxiv_id,
                                p.doi,
                                str(p.pubmed_id or ""),
                                p.pdf_url,
                            ):
                                if ident and str(ident).strip():
                                    approved_graph_ids.add(str(ident).strip())

                await db.commit()
                db_committed = True
            except HTTPException:
                raise
            except Exception as exc:
                logger.warning("Could not update status for review %s: %s", review_id, exc)

    if num_id is not None and review is not None:
        background_tasks.add_task(
            _safe_record_audit_event,
            review_id=num_id,
            agent_name="human_interrupt",
            status="submitted",
            message=f"User submitted approval decision '{request.user_decision}'",
            payload={
                "decision": request.user_decision,
                "submitted_count": len(request.approved_paper_ids),
                "submitted_paper_ids": list(request.approved_paper_ids),
                "approved_count": (
                    approved_db_count
                    if (db_committed and request.user_decision == "continue")
                    else 0
                ),
            },
        )

    background_tasks.add_task(
        _resume_graph,
        review_id,
        {
            "user_decision": request.user_decision,
            "approved_paper_ids": list(approved_graph_ids or request.approved_paper_ids),
        },
    )
    return {"status": "resumed", "review_id": review_id}


@router.post(
    "/{review_id}/chat",
    response_model=ChatResponse,
    summary="Chat with literature review using RAG",
)
async def chat_with_review(
    review_id: int,
    request: ChatRequest,
    db: AsyncSession = Depends(get_db),  # noqa: B008
    _rate_limit: bool = Depends(chat_review_rate_limiter),
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> ChatResponse:
    """Perform pgvector similarity search and generate a grounded chat response."""
    review_result = await db.execute(
        select(LiteratureReview).where(LiteratureReview.id == review_id)
    )
    review = review_result.scalar_one_or_none()

    if review is None:
        raise HTTPException(
            status_code=404,
            detail="Literature review not found",
        )

    _check_review_access(review, current_user)

    chunks = await similarity_search(
        db,
        query_text=request.question,
        review_id=review_id,
        top_k=4,
    )

    result = await generate_rag_chat_response(
        request.question,
        chunks,
        [message.model_dump() for message in request.history],
    )

    return ChatResponse(
        answer=result["answer"],
        citations=result["citations"],
    )


@router.post(
    "/{review_id}/retry",
    summary="Retry or resume a failed or interrupted review pipeline",
)
async def retry_review(
    review_id: int,
    background_tasks: BackgroundTasks,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
):
    """Resume review execution from its latest LangGraph checkpoint."""
    review_result = await db.execute(
        select(LiteratureReview).where(LiteratureReview.id == review_id)
    )
    review = review_result.scalar_one_or_none()
    if not review:
        raise HTTPException(status_code=404, detail="Literature review not found")

    _check_review_access(review, current_user)

    if review.status != ReviewStatus.FAILED.value:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot retry review with status '{review.status}'. "
                "Only failed reviews can be resumed."
            ),
        )

    background_tasks.add_task(_retry_failed_review, str(review_id))

    return {
        "status": "resuming",
        "review_id": review_id,
        "message": "Review pipeline resumption initiated from checkpoint.",
    }


@router.get(
    "/{review_id}/audit",
    response_model=ReviewAuditTimelineResponse,
    summary="Get chronological agent audit and execution timeline for a review",
)
async def get_review_audit(
    review_id: int,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> ReviewAuditTimelineResponse:
    """Fetch all agent lifecycle events and milestone logs recorded for a literature review."""
    if current_user is None:
        raise HTTPException(
            status_code=401,
            detail="Authentication required to view audit timeline.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    review_result = await db.execute(
        select(LiteratureReview).where(LiteratureReview.id == review_id)
    )
    review = review_result.scalar_one_or_none()
    if not review:
        raise HTTPException(status_code=404, detail="Literature review not found")

    _check_review_access(review, current_user)

    logs = await AuditService.get_review_audit_timeline(db, review_id)
    return ReviewAuditTimelineResponse(
        review_id=review_id,
        total_events=len(logs),
        logs=[ReviewLogItem.model_validate(log) for log in logs],
    )


@router.get(
    "/{review_id}/graph",
    response_model=CitationGraphResponse,
    summary="Get citation and thematic knowledge graph topology for a review",
    responses={413: {"description": "Review exceeds the supported graph size"}},
)
async def get_review_graph(
    review_id: int,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Optional[User], Depends(get_current_user_optional)] = None,
) -> CitationGraphResponse:
    """Fetch topological graph of approved papers, clusters, and citation links."""
    review_result = await db.execute(
        select(LiteratureReview).where(LiteratureReview.id == review_id)
    )
    review = review_result.scalar_one_or_none()
    if not review:
        raise HTTPException(status_code=404, detail="Literature review not found")

    _check_review_access(review, current_user)

    try:
        return await CitationGraphService.build_citation_graph(db, review_id)
    except GraphSizeLimitExceeded as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
