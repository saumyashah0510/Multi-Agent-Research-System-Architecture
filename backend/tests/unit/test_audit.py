"""Unit tests for Agent Audit Logging & Timeline Endpoint (Issue BE-17)."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import app.api.v1.reviews as reviews_api
import pytest
from app.api.deps import get_current_user_optional, get_db
from app.api.v1.reviews import _safe_record_audit_event
from app.main import app
from app.models.log import ExecutionLog, ReviewLog
from app.models.review import LiteratureReview, ReviewStatus
from app.models.user import User
from app.schemas.audit import ReviewAuditTimelineResponse, ReviewLogItem
from app.services.audit_service import AuditService
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


@pytest.fixture(autouse=True)
def clean_dependency_overrides():
    """Ensure FastAPI dependency overrides do not leak between tests."""
    yield
    app.dependency_overrides.clear()


def _make_auth_user(user_id: int = 1, email: str = "researcher@example.com") -> User:
    return User(
        id=user_id,
        email=email,
        name="Researcher",
        hashed_password="pw",
        is_active=True,
    )


def test_review_log_item_schema_validation():
    """Verify that ReviewLogItem validates milestone payload accurately."""
    item = ReviewLogItem(
        id=1,
        review_id=181,
        agent_name="query_expansion",
        status="completed",
        message="Expanded 5 search queries",
        payload={"queries_count": 5, "duration_s": 1.2},
        created_at=datetime.now(timezone.utc),
    )
    assert item.review_id == 181
    assert item.agent_name == "query_expansion"
    assert item.payload["queries_count"] == 5


def test_timeline_response_schema_validation():
    """Verify that ReviewAuditTimelineResponse aggregates logs properly."""
    now = datetime.now(timezone.utc)
    item1 = ReviewLogItem(
        id=1,
        review_id=181,
        agent_name="query_expansion",
        status="completed",
        message="Expanded queries",
        payload={"count": 5},
        created_at=now,
    )
    item2 = ReviewLogItem(
        id=2,
        review_id=181,
        agent_name="pdf_extraction",
        status="completed",
        message="Extracted PDFs",
        payload={"count": 21},
        created_at=now,
    )

    response = ReviewAuditTimelineResponse(
        review_id=181,
        total_events=2,
        logs=[item1, item2],
    )
    assert response.review_id == 181
    assert response.total_events == 2
    assert len(response.logs) == 2


class FakeAuditDB:
    """In-memory async database session for testing AuditService persistence."""

    def __init__(self):
        self.logs: list[ReviewLog] = []
        self.execution_logs: list[ExecutionLog] = []
        self.added = []
        self._next_id = 1
        self.commit = AsyncMock()
        self.rollback = AsyncMock()

    def add(self, item):
        self.added.append(item)
        if isinstance(item, ReviewLog):
            if item.id is None:
                item.id = self._next_id
                self._next_id += 1
            if getattr(item, "created_at", None) is None:
                item.created_at = datetime.now(timezone.utc)
            self.logs.append(item)
        elif isinstance(item, ExecutionLog):
            if item.id is None:
                item.id = self._next_id
                self._next_id += 1
            if getattr(item, "timestamp", None) is None:
                item.timestamp = datetime.now(timezone.utc)
            self.execution_logs.append(item)

    async def refresh(self, item):
        if item.id is None:
            item.id = self._next_id
            self._next_id += 1
        if isinstance(item, ReviewLog) and getattr(item, "created_at", None) is None:
            item.created_at = datetime.now(timezone.utc)

    async def execute(self, statement):
        mock_result = MagicMock()
        sorted_logs = sorted(
            list(self.logs),
            key=lambda entry: (entry.created_at or datetime.min, entry.id or 0),
        )
        mock_result.scalars.return_value.all.return_value = sorted_logs
        return mock_result


class _SyncToAsyncSessionAdapter:
    """Wrap a real SQLAlchemy Session so AuditService async queries execute against SQLite."""

    def __init__(self, sync_session):
        self._session = sync_session

    def add(self, instance):
        self._session.add(instance)

    async def commit(self):
        self._session.commit()

    async def rollback(self):
        self._session.rollback()

    async def refresh(self, instance):
        self._session.refresh(instance)

    async def execute(self, statement):
        return self._session.execute(statement)

    def close(self):
        self._session.close()


@pytest.mark.asyncio
async def test_audit_timeline_database_persistence():
    """Verify that AuditService inserts and retrieves chronological logs."""
    fake_db = FakeAuditDB()
    base_time = datetime(2026, 11, 22, 10, 0, 0, tzinfo=timezone.utc)

    log1 = await AuditService.record_review_event(
        db=fake_db,
        review_id=42,
        agent_name="query_expansion",
        status="completed",
        message="Expanded into 4 academic sub-queries",
        payload={"sub_queries": ["q1", "q2", "q3", "q4"], "duration_s": 1.2},
    )
    assert log1 is not None
    log1.created_at = base_time

    log2 = await AuditService.record_review_event(
        db=fake_db,
        review_id=42,
        agent_name="paper_discovery",
        status="completed",
        message="Discovered 30 papers across arXiv and PubMed",
        payload={"total_count": 30, "arxiv_count": 20, "pubmed_count": 10},
    )
    assert log2 is not None
    log2.created_at = base_time + timedelta(seconds=10)

    log3 = await AuditService.record_review_event(
        db=fake_db,
        review_id=42,
        agent_name="screening",
        status="completed",
        message="Screened 15 relevant papers",
        payload={"screened_count": 15, "passed_count": 15, "failed_count": 15},
    )
    assert log3 is not None
    log3.created_at = base_time + timedelta(seconds=20)

    log4 = await AuditService.record_review_event(
        db=fake_db,
        review_id=42,
        agent_name="human_interrupt",
        status="paused",
        message="Awaiting human-in-the-loop candidate paper selection",
        payload={"candidate_count": 15},
    )
    assert log4 is not None
    log4.created_at = base_time + timedelta(seconds=30)

    timeline = await AuditService.get_review_audit_timeline(db=fake_db, review_id=42)

    assert len(timeline) == 4
    assert [entry.agent_name for entry in timeline] == [
        "query_expansion",
        "paper_discovery",
        "screening",
        "human_interrupt",
    ]
    assert (
        timeline[0].created_at
        <= timeline[1].created_at
        <= timeline[2].created_at
        <= timeline[3].created_at
    )
    assert timeline[0].payload["duration_s"] == 1.2
    assert timeline[1].payload["arxiv_count"] == 20
    fake_db.commit.assert_awaited()


@pytest.mark.asyncio
async def test_audit_timeline_real_sqlite_fresh_session(tmp_path):
    """Verify DB persistence, scoping, and chronological ordering across fresh SQLite sessions."""
    db_path = tmp_path / "audit_test.db"
    engine = create_engine(f"sqlite:///{db_path}")
    LiteratureReview.__table__.metadata.create_all(
        engine,
        tables=[User.__table__, LiteratureReview.__table__, ReviewLog.__table__],
    )
    SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)

    base_time = datetime(2026, 11, 22, 12, 0, 0, tzinfo=timezone.utc)

    # Writer session: seed reviews and insert logs out of timestamp order + another review
    sync_writer = SessionLocal()
    try:
        sync_writer.add(
            LiteratureReview(id=42, user_query="Quantum Computing", status="running", user_id=None)
        )
        sync_writer.add(
            LiteratureReview(id=99, user_query="Other Review", status="running", user_id=None)
        )
        sync_writer.commit()

        writer_db = _SyncToAsyncSessionAdapter(sync_writer)
        # Insert 3rd event first (+30s)
        ev_third = await AuditService.record_review_event(
            db=writer_db,
            review_id=42,
            agent_name="screening",
            status="completed",
            message="Third chronologically",
            payload={"step": 3},
        )
        # Insert 1st event second (+10s)
        ev_first = await AuditService.record_review_event(
            db=writer_db,
            review_id=42,
            agent_name="query_expansion",
            status="completed",
            message="First chronologically",
            payload={"step": 1},
        )
        # Insert 2nd event third (+20s)
        ev_second = await AuditService.record_review_event(
            db=writer_db,
            review_id=42,
            agent_name="paper_discovery",
            status="completed",
            message="Second chronologically",
            payload={"step": 2},
        )
        # Insert unrelated event for review 99
        ev_other = await AuditService.record_review_event(
            db=writer_db,
            review_id=99,
            agent_name="query_expansion",
            status="started",
            message="Other review event",
            payload={"step": 0},
        )

        assert ev_third is not None and ev_first is not None
        assert ev_second is not None and ev_other is not None

        ev_third.created_at = base_time + timedelta(seconds=30)
        ev_first.created_at = base_time + timedelta(seconds=10)
        ev_second.created_at = base_time + timedelta(seconds=20)
        ev_other.created_at = base_time + timedelta(seconds=5)
        sync_writer.commit()
    finally:
        sync_writer.close()

    # Fresh reader session: verify real SQL query filtering and chronological ordering
    sync_reader = SessionLocal()
    try:
        reader_db = _SyncToAsyncSessionAdapter(sync_reader)
        timeline = await AuditService.get_review_audit_timeline(db=reader_db, review_id=42)

        assert len(timeline) == 3
        assert all(row.review_id == 42 for row in timeline)
        assert [row.agent_name for row in timeline] == [
            "query_expansion",
            "paper_discovery",
            "screening",
        ]
        assert [row.payload["step"] for row in timeline] == [1, 2, 3]
    finally:
        sync_reader.close()
        engine.dispose()


@pytest.mark.asyncio
async def test_record_review_event_db_failure_recovers_gracefully():
    """Verify that transient database failures are handled safely without crashing."""
    mock_db = MagicMock()
    mock_db.commit = AsyncMock(side_effect=Exception("Neon DB connection timeout"))
    mock_db.rollback = AsyncMock()

    result = await AuditService.record_review_event(
        db=mock_db,
        review_id=99,
        agent_name="pdf_extraction",
        status="completed",
        message="Extracted sections from 5 papers",
        payload={"cached_count": 5},
    )

    assert result is None
    mock_db.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_get_review_audit_timeline_propagates_db_errors():
    """Verify that DB query errors propagate instead of masquerading as an empty timeline."""
    failing_db = MagicMock()
    failing_db.execute = AsyncMock(side_effect=RuntimeError("Neon DB connection lost"))

    with pytest.raises(RuntimeError, match="Neon DB connection lost"):
        await AuditService.get_review_audit_timeline(db=failing_db, review_id=42)


@pytest.mark.asyncio
async def test_record_and_get_system_execution_logs():
    """Verify global ExecutionLog persistence and chronological retrieval."""
    mock_db = MagicMock()
    mock_db.add = MagicMock()
    mock_db.commit = AsyncMock()
    mock_db.refresh = AsyncMock()

    log = await AuditService.record_execution_event(
        db=mock_db,
        agent_name="system_monitor",
        message="System check passed",
    )
    assert log is not None
    assert log.agent_name == "system_monitor"
    assert log.message == "System check passed"
    mock_db.commit.assert_awaited_once()

    mock_result = MagicMock()
    mock_result.scalars.return_value.all.return_value = [log]
    mock_db.execute = AsyncMock(return_value=mock_result)

    logs = await AuditService.get_system_execution_logs(db=mock_db, limit=10)
    assert len(logs) == 1
    assert logs[0].agent_name == "system_monitor"


def test_get_review_audit_endpoint_requires_authentication():
    """Anonymous callers must receive 401 Unauthorized on GET /api/v1/reviews/{id}/audit."""
    client = TestClient(app)

    async def override_get_user():
        return None

    app.dependency_overrides[get_current_user_optional] = override_get_user

    response = client.get("/api/v1/reviews/123/audit")
    assert response.status_code == 401


def test_get_review_audit_endpoint_not_found():
    """Calling GET /api/v1/reviews/{id}/audit on non-existent review returns 404."""
    client = TestClient(app)
    auth_user = _make_auth_user(user_id=10)

    async def override_get_db():
        mock_db = MagicMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = None
        mock_db.execute = AsyncMock(return_value=mock_result)
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user_optional] = lambda: auth_user

    response = client.get("/api/v1/reviews/99999/audit")
    assert response.status_code == 404
    assert response.json()["detail"] == "Literature review not found"


def test_get_review_audit_endpoint_success():
    """Calling GET /api/v1/reviews/{id}/audit on existing review returns 200 with timeline."""
    client = TestClient(app)
    now = datetime.now(timezone.utc)
    owner = _make_auth_user(user_id=10)

    test_review = LiteratureReview(
        id=123,
        user_query="Quantum Error Correction",
        status="completed",
        user_id=10,
        created_at=now,
    )

    log_entry_1 = ReviewLog(
        id=1,
        review_id=123,
        agent_name="query_expansion",
        status="completed",
        message="Expanded 5 search queries",
        payload={"queries_count": 5, "duration_s": 1.1},
        created_at=now,
    )
    log_entry_2 = ReviewLog(
        id=2,
        review_id=123,
        agent_name="report_synthesis",
        status="completed",
        message="Literature review synthesized",
        payload={"chapters_generated": 6},
        created_at=now + timedelta(seconds=15),
    )

    async def override_get_db():
        mock_db = MagicMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = test_review
        mock_db.execute = AsyncMock(return_value=mock_result)
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user_optional] = lambda: owner

    with patch.object(
        AuditService,
        "get_review_audit_timeline",
        new=AsyncMock(return_value=[log_entry_1, log_entry_2]),
    ):
        response = client.get("/api/v1/reviews/123/audit")
        assert response.status_code == 200
        data = response.json()
        assert data["review_id"] == 123
        assert data["total_events"] == 2
        assert len(data["logs"]) == 2
        assert data["logs"][0]["agent_name"] == "query_expansion"
        assert data["logs"][0]["status"] == "completed"
        assert data["logs"][0]["payload"]["queries_count"] == 5
        assert data["logs"][1]["agent_name"] == "report_synthesis"
        assert data["logs"][1]["payload"]["chapters_generated"] == 6


def test_get_review_audit_endpoint_access_control_forbidden():
    """Users cannot view audit timeline for reviews owned by other users (403 Forbidden)."""
    client = TestClient(app)
    now = datetime.now(timezone.utc)

    review_user_10 = LiteratureReview(
        id=200,
        user_query="Deep Learning",
        status="completed",
        user_id=10,
        created_at=now,
    )

    current_user_99 = _make_auth_user(user_id=99, email="intruder@example.com")

    async def override_get_db():
        mock_db = MagicMock()
        mock_result = MagicMock()
        mock_result.scalar_one_or_none.return_value = review_user_10
        mock_db.execute = AsyncMock(return_value=mock_result)
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user_optional] = lambda: current_user_99

    response = client.get("/api/v1/reviews/200/audit")
    assert response.status_code == 403
    assert response.json()["detail"] == "You do not have permission to access this review."


@pytest.mark.asyncio
async def test_safe_record_audit_event_resilience_and_non_int_guard(monkeypatch):
    """Verify _safe_record_audit_event ignores synthetic IDs and handles DB failures."""
    session_factory = MagicMock()
    monkeypatch.setattr(reviews_api, "AsyncSessionLocal", session_factory)

    # Synthetic string ID must never trigger a DB write
    await _safe_record_audit_event(
        review_id="review-abc123",
        agent_name="query_expansion",
        status="started",
        message="Fallback run",
    )
    session_factory.assert_not_called()

    mock_session_context = MagicMock()
    mock_session_context.__aenter__ = AsyncMock(side_effect=Exception("Database pool down"))
    mock_session_context.__aexit__ = AsyncMock(return_value=False)

    monkeypatch.setattr(reviews_api, "AsyncSessionLocal", lambda: mock_session_context)

    await _safe_record_audit_event(
        review_id=999,
        agent_name="screening",
        status="completed",
        message="Screened papers",
        payload={"count": 10},
    )


@pytest.mark.asyncio
async def test_create_review_task_fallback_never_uses_review_id_1(monkeypatch):
    """When review creation yields no DB ID, _run_initial_graph must not receive ID 1."""
    captured_args = []

    async def fake_run_initial_graph(review_id, query, citation_format, max_papers):
        captured_args.append(review_id)

    monkeypatch.setattr(reviews_api, "_run_initial_graph", fake_run_initial_graph)

    mock_db = AsyncMock()
    mock_db.commit = AsyncMock(side_effect=RuntimeError("DB insert failed"))

    req = reviews_api.ReviewCreateRequest(query="Fault-tolerant quantum computing systems")
    res = await reviews_api.create_review_task(
        request=req,
        background_tasks=None,
        db=mock_db,
        _rate_limit=True,
        current_user=None,
    )

    assert res["status"] == "accepted"
    assert isinstance(res["review_id"], str)
    assert res["review_id"].startswith("review-")
    # Yield so create_task runs
    import asyncio

    await asyncio.sleep(0)
    assert captured_args == [res["review_id"]]


@pytest.mark.asyncio
async def test_approve_papers_stops_on_db_lookup_failure():
    """DB lookup errors during approve_papers must raise 503 and skip audit/resume tasks."""
    failing_db = AsyncMock()
    failing_db.get = AsyncMock(side_effect=RuntimeError("DB timeout"))

    bg = MagicMock()
    bg.add_task = MagicMock()

    req = reviews_api.ReviewApprovalRequest(user_decision="continue", approved_paper_ids=["1"])

    with pytest.raises(HTTPException) as exc_info:
        await reviews_api.approve_papers("42", req, bg, failing_db, current_user=None)

    assert exc_info.value.status_code == 503
    bg.add_task.assert_not_called()


@pytest.mark.asyncio
async def test_approve_papers_enqueues_audit_before_resume_with_submitted_counts():
    """approve_papers must enqueue audit write before _resume_graph and separate submitted vs approved counts."""
    review = LiteratureReview(id=42, user_query="AI", status="awaiting_user_input", user_id=None)
    mock_db = AsyncMock()
    mock_db.get = AsyncMock(return_value=review)
    mock_db.commit = AsyncMock()

    bg_calls = []

    class RecordingBg:
        def add_task(self, func, *args, **kwargs):
            bg_calls.append((func, args, kwargs))

    req = reviews_api.ReviewApprovalRequest(
        user_decision="find_more",
        approved_paper_ids=["paper-1", "paper-1"],
    )

    res = await reviews_api.approve_papers("42", req, RecordingBg(), mock_db, current_user=None)
    assert res == {"status": "resumed", "review_id": "42"}
    assert len(bg_calls) == 2
    assert bg_calls[0][0] is reviews_api._safe_record_audit_event
    assert bg_calls[1][0] is reviews_api._resume_graph
    payload = bg_calls[0][2]["payload"]
    assert payload["submitted_count"] == 2
    assert payload["submitted_paper_ids"] == ["paper-1", "paper-1"]
    assert payload["approved_count"] == 0


@pytest.mark.asyncio
async def test_resume_graph_report_save_failure_does_not_mark_export_ready(monkeypatch):
    """If final report DB commit fails, export_status must not be recorded as 'ready'."""
    recorded_events = []

    async def fake_audit(review_id, agent_name, status, message, payload=None):
        recorded_events.append((agent_name, status, message, payload or {}))

    monkeypatch.setattr(reviews_api, "_safe_record_audit_event", fake_audit)
    monkeypatch.setattr(reviews_api, "publish_review_event", AsyncMock())

    failing_session = MagicMock()
    failing_session.get = AsyncMock(
        return_value=SimpleNamespace(id=55, status="report_synthesis", synthesized_review=None)
    )
    failing_session.commit = AsyncMock(side_effect=RuntimeError("Commit failed"))

    ctx = MagicMock()
    ctx.__aenter__ = AsyncMock(return_value=failing_session)
    ctx.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(reviews_api, "AsyncSessionLocal", lambda: ctx)

    class FakeGraph:
        async def aget_state(self, _cfg):
            return SimpleNamespace(next=("report_synthesis",))

        async def astream(self, _inp, config=None, stream_mode=None):
            yield {
                "report_synthesis": {"synthesized_review": {"thematic_clusters": [{"title": "C1"}]}}
            }

    monkeypatch.setattr(reviews_api, "graph", FakeGraph())

    await reviews_api._resume_graph("55", None)

    assert any(
        agent == "report_synthesis" and payload.get("export_status") == "failed"
        for agent, _, _, payload in recorded_events
    )
    assert not any(payload.get("export_status") == "ready" for _, _, _, payload in recorded_events)
    assert any(
        agent == "orchestrator" and status == "failed" for agent, status, _, _ in recorded_events
    )


@pytest.mark.asyncio
async def test_retry_failed_review_records_checkpoint_lookup_failure(monkeypatch):
    """Checkpoint lookup exceptions on a FAILED review must still record a failure audit log."""
    recorded_events = []

    async def fake_audit(review_id, agent_name, status, message, payload=None):
        recorded_events.append((review_id, agent_name, status, message))

    monkeypatch.setattr(reviews_api, "_safe_record_audit_event", fake_audit)
    monkeypatch.setattr(reviews_api, "publish_review_event", AsyncMock())

    failed_review = SimpleNamespace(id=77, status=ReviewStatus.FAILED.value)
    session = MagicMock()
    session.get = AsyncMock(return_value=failed_review)

    ctx = MagicMock()
    ctx.__aenter__ = AsyncMock(return_value=session)
    ctx.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(reviews_api, "AsyncSessionLocal", lambda: ctx)

    class BrokenGraph:
        async def aget_state(self, _cfg):
            raise RuntimeError("Checkpoint store unreachable")

    monkeypatch.setattr(reviews_api, "graph", BrokenGraph())

    await reviews_api._retry_failed_review("77")

    assert len(recorded_events) == 1
    assert recorded_events[0][0] == 77
    assert recorded_events[0][1] == "orchestrator"
    assert recorded_events[0][2] == "failed"
    assert "Checkpoint store unreachable" in recorded_events[0][3]


@pytest.mark.asyncio
async def test_initial_graph_redis_failure_preserves_audit_and_atomic_pause(monkeypatch):
    """Redis publish failures must not prevent audit logging or atomic AWAITING_USER_INPUT pause."""
    recorded_events = []

    async def fake_audit(review_id, agent_name, status, message, payload=None):
        recorded_events.append((agent_name, status))

    monkeypatch.setattr(reviews_api, "_safe_record_audit_event", fake_audit)
    monkeypatch.setattr(
        reviews_api,
        "publish_review_event",
        AsyncMock(side_effect=RuntimeError("Redis unavailable")),
    )

    added_objects = []
    review_obj = SimpleNamespace(id=88, status=ReviewStatus.QUERY_EXPANSION.value)

    class AtomicFakeSession:
        async def get(self, model, review_id):
            return review_obj

        def add(self, obj):
            added_objects.append(obj)

        async def commit(self):
            return None

    ctx = MagicMock()
    ctx.__aenter__ = AsyncMock(return_value=AtomicFakeSession())
    ctx.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(reviews_api, "AsyncSessionLocal", lambda: ctx)

    class FakeGraph:
        async def astream(self, _init, config=None, stream_mode=None):
            yield {"query_expansion": {"search_queries": ["q1"]}}
            yield {"screening": {"screened_papers": [{"title": "Paper 1", "relevance_score": 0.9}]}}

    monkeypatch.setattr(reviews_api, "graph", FakeGraph())

    await reviews_api._run_initial_graph(88, "Quantum Error Correction")

    assert ("query_expansion", "started") in recorded_events
    assert ("query_expansion", "completed") in recorded_events
    assert review_obj.status == ReviewStatus.AWAITING_USER_INPUT.value
    pause_logs = [
        obj
        for obj in added_objects
        if isinstance(obj, ReviewLog) and obj.agent_name == "human_interrupt"
    ]
    assert len(pause_logs) == 1
    assert pause_logs[0].status == "paused"


@pytest.mark.asyncio
async def test_record_review_event_defaults_payload_and_timestamp():
    """Payload defaults to {}, and timestamp is set if DB does not populate it."""
    db = SimpleNamespace(
        add=MagicMock(),
        commit=AsyncMock(),
        rollback=AsyncMock(),
    )

    result = await AuditService.record_review_event(
        db=db,
        review_id=123,
        agent_name="screening",
        status="completed",
        message="Screening completed",
        payload=None,
    )

    assert result is not None
    assert result.payload == {}
    assert result.created_at is not None
    assert result.created_at.tzinfo is not None

    db.add.assert_called_once_with(result)
    db.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_record_review_event_supports_sync_refresh():
    """A synchronous refresh method should not be awaited."""
    db = SimpleNamespace(
        add=MagicMock(),
        commit=AsyncMock(),
        refresh=MagicMock(return_value=None),
        rollback=AsyncMock(),
    )

    result = await AuditService.record_review_event(
        db=db,
        review_id=321,
        agent_name="query_expansion",
        status="started",
        message="Expanding query",
    )

    assert result is not None
    db.refresh.assert_called_once_with(result)
    assert result.created_at is not None


@pytest.mark.asyncio
async def test_record_review_event_refresh_failure_rolls_back():
    """Refresh failure should return None and attempt rollback."""
    db = SimpleNamespace(
        add=MagicMock(),
        commit=AsyncMock(),
        refresh=AsyncMock(side_effect=RuntimeError("Refresh failed")),
        rollback=AsyncMock(side_effect=RuntimeError("Rollback failed")),
    )

    result = await AuditService.record_review_event(
        db=db,
        review_id=456,
        agent_name="paper_discovery",
        status="completed",
        message="Found papers",
    )

    assert result is None
    db.commit.assert_awaited_once()
    db.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_record_execution_event_db_failure_rolls_back():
    """Execution event commit failure should return None and rollback."""
    db = SimpleNamespace(
        add=MagicMock(),
        commit=AsyncMock(side_effect=RuntimeError("Commit failed")),
        rollback=AsyncMock(),
    )

    result = await AuditService.record_execution_event(
        db=db,
        agent_name="system_monitor",
        message="System check failed",
    )

    assert result is None
    db.add.assert_called_once()
    db.commit.assert_awaited_once()
    db.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_record_execution_event_sets_timestamp_without_refresh():
    """Execution timestamp should be assigned when DB does not populate it."""
    db = SimpleNamespace(
        add=MagicMock(),
        commit=AsyncMock(),
        rollback=AsyncMock(),
    )

    result = await AuditService.record_execution_event(
        db=db,
        agent_name="system_monitor",
        message="System check passed",
    )

    assert result is not None
    assert result.timestamp is not None
    assert result.timestamp.tzinfo is not None


@pytest.mark.asyncio
async def test_get_system_execution_logs_applies_order_and_limit():
    """Execution logs query should sort newest first and apply requested limit."""
    mock_result = MagicMock()
    mock_result.scalars.return_value.all.return_value = []

    db = SimpleNamespace(
        execute=AsyncMock(return_value=mock_result),
    )

    result = await AuditService.get_system_execution_logs(
        db=db,
        limit=7,
    )

    assert result == []
    db.execute.assert_awaited_once()

    statement = db.execute.await_args.args[0]

    # SQLAlchemy's SELECT statement stores the limit and ordering.
    assert statement._limit_clause.value == 7

    order_by = str(statement._order_by_clauses[0]).upper()
    assert "TIMESTAMP" in order_by
    assert "DESC" in order_by
