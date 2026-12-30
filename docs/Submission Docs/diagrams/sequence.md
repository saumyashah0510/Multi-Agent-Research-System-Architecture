# Sequence Diagrams

This document contains end-to-end sequence diagrams detailing user authentication & OAuth 2.0, search initialization, human-in-the-loop paper approval, real-time WebSocket event streaming, agent audit timeline & PDF modal inspection, review retrieval, and PDF export, RAG chat & citation graph flows.

## 📌 Table of Contents
1. [1. User Authentication & OAuth 2.0 Flow](#1-user-authentication--oauth-20-flow)
2. [2. Research Initialization & Early Screening](#2-research-initialization--early-screening)
3. [3. Human-in-the-Loop Approval & "Find More" Loop](#3-human-in-the-loop-approval--find-more-loop)
4. [4. Review Processing & Real-Time WebSocket Streaming](#4-review-processing--real-time-websocket-streaming)
5. [5. Agent Audit Timeline & PDF Section Modal Data Fetching](#5-agent-audit-timeline--pdf-section-modal-data-fetching)
6. [6. Past Reviews Listing & Detail Retrieval](#6-past-reviews-listing--detail-retrieval)
7. [7. PDF Export, RAG Chat & Citation Knowledge Graph Flow](#7-pdf-export-rag-chat--citation-knowledge-graph-flow)

---

## 1. User Authentication & OAuth 2.0 Flow

Sequence of HTTP calls for user registration, bcrypt password login, Google/GitHub OAuth 2.0 code exchange, JWT token issue, and session verification.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL DB

    User->>FE: Fills email & password on /signup
    activate FE
    FE->>API: POST /api/v1/auth/register {email, password, full_name}
    activate API
    API->>DB: Check if user email exists & INSERT user (bcrypt hash)
    activate DB
    DB-->>API: User record created
    deactivate DB
    API-->>FE: HTTP 201 Created {access_token: "JWT-Token", user}
    deactivate API
    FE->>FE: Save JWT in localStorage
    FE-->>User: Redirect to /dashboard
    deactivate FE

    User->>FE: Returns later on /login or clicks Google/GitHub OAuth
    activate FE
    alt Email & Password Login
        FE->>API: POST /api/v1/auth/login {email, password}
    else Google / GitHub OAuth 2.0 (/auth/callback)
        FE->>API: POST /api/v1/auth/google or /github {code}
    end
    activate API
    API->>DB: Verify credentials or upsert OAuth user
    activate DB
    DB-->>API: Authenticated User record
    deactivate DB
    API-->>FE: HTTP 200 OK {access_token: "JWT-Token", token_type: "bearer"}
    deactivate API
    FE->>FE: Save JWT in localStorage & verify GET /api/v1/auth/me
    FE-->>User: Authenticated session active on /dashboard
    deactivate FE
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `POST /api/v1/auth/register` | User signup route handler | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `POST /api/v1/auth/login` | Email/password login route handler | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `POST /api/v1/auth/google` / `/github` | OAuth 2.0 code exchange endpoints | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |

---

## 2. Research Initialization & Early Screening

Sequence showing initial topic prompt submission, review creation in database, and initial candidate paper screening (Checkpoints 1-3).

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL DB
    participant Redis as Redis Cache
    participant AG as LangGraph Orchestrator

    User->>FE: Submits topic prompt on /dashboard
    activate FE
    FE->>API: POST /api/v1/reviews/ {query, max_papers: 10}
    activate API
    API->>DB: INSERT into literature_reviews (user_query, status: "pending")
    activate DB
    DB-->>API: LiteratureReview created (id: 101)
    deactivate DB
    API->>AG: Async launch build_literature_review_graph(review_id: 101)
    API-->>FE: HTTP 202 Accepted {review_id: 101, status: "pending"}
    deactivate API

    AG->>AG: Agent 1: Deconstruct query into 3 sub-queries
    AG->>Redis: Publish review:101:events (Checkpoint 1)
    AG->>Redis: Query cache for academic papers
    alt Cache Miss
        AG->>AG: Agent 2: Search ArXiv, PubMed, OpenAlex
        AG->>Redis: Cache raw search papers (TTL 3600s)
    end
    AG->>Redis: Publish review:101:events (Checkpoint 2)
    AG->>AG: Agent 3: Score abstracts with Gemini LLM (score >= 0.6)
    AG->>AG: Agent 3: Verify full-text availability (filter paywalled abstracts)
    AG->>DB: INSERT into review_logs (Checkpoint 3 completed)
    AG->>Redis: Publish review:101:events (Checkpoint 3)
    AG->>AG: Pause graph at Checkpoint 4 (Human Interrupt)
    FE-->>User: Render Paper Approval Grid with guaranteed full-text candidate papers
    deactivate FE
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `POST /api/v1/reviews/` | Create review task endpoint | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py#L33) |
| `build_literature_review_graph()` | Orchestrator state graph compilation | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py#L4) |
| `search_academic_papers()` | Multi-source literature fetcher | [backend/app/services/search_service.py](../../backend/app/services/search_service.py#L356) |

---

## 3. Human-in-the-Loop Approval & "Find More" Loop

Sequence showing human paper selection approval or triggering the conditional loop back to discover additional literature.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL DB
    participant AG as LangGraph Orchestrator

    User->>FE: Inspects screened papers on /dashboard?tab=papers
    alt User clicks "Find More Papers"
        User->>FE: Clicks "Find More Papers"
        activate FE
        FE->>API: POST /api/v1/reviews/101/approve {user_decision: "find_more", approved_paper_ids: []}
        activate API
        API->>DB: UPDATE review_logs SET user_decision = 'find_more'
        API->>AG: Resume graph (Conditional Loop Back)
        API-->>FE: HTTP 200 OK {status: "searching_more"}
        deactivate API
        AG->>AG: Loop back to Agent 1 (Expand queries & search deeper)
        FE-->>User: Re-renders loading animation with sub-query expansion
        deactivate FE
    else User approves papers
        User->>FE: Selects paper checkboxes & clicks "Approve & Continue"
        activate FE
        FE->>API: POST /api/v1/reviews/101/approve {user_decision: "continue", approved_paper_ids: [1, 2, 5]}
        activate API
        API->>DB: UPDATE papers SET is_approved = true WHERE id IN (1, 2, 5)
        activate DB
        DB-->>API: Records updated
        deactivate DB
        API->>AG: Resume graph execution (Proceed to Agent 5)
        API-->>FE: HTTP 200 OK {status: "approved", approved_count: 3}
        deactivate API
        FE-->>User: Instant redirect to /review/101
        deactivate FE
    end
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `submitHumanDecision()` | Frontend approval dispatcher | [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts#L34) |
| `POST /api/v1/reviews/{id}/approve` | Backend paper approval route | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py#L53) |
| `PaperGrid` | Interactive paper selection grid | [frontend/src/components/dashboard/paper-grid.tsx](../../frontend/src/components/dashboard/paper-grid.tsx) |

---

## 4. Review Processing & Real-Time WebSocket Streaming

Sequence showing real-time event streaming over WebSockets backed by Redis Pub/Sub as Agents 5 through 9 execute.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant WS as FastAPI WebSocket Manager
    participant Redis as Redis PubSub Channel
    participant AG as LangGraph Orchestrator
    participant DB as PostgreSQL DB

    FE->>WS: Connect ws://localhost:8000/api/v1/ws/reviews/101
    activate WS
    WS->>Redis: Subscribe to channel review:101:events
    activate Redis
    WS-->>FE: Connection Established (TCP Stream Active)

    AG->>AG: Agent 5: S3 read check / Multi-source PDF resolution (arXiv, PMC, bioRxiv, Unpaywall)
    AG->>AG: Agent 5: Parse sections & cache valid PDF stream to AWS S3
    AG->>Redis: PUBLISH review:101:events {event: "checkpoint_update", step: 5}
    Redis-->>WS: Push real-time event frame
    WS-->>FE: WS Message frame (Step 5 PDF Extractor Completed)
    FE->>FE: Update Checkpoint Stepper UI Card

    AG->>AG: Agent 6: Chunk text (500 tokens) & generate 384D embeddings
    AG->>DB: INSERT into paper_chunks
    AG->>Redis: PUBLISH review:101:events {event: "checkpoint_update", step: 6}
    Redis-->>WS: Push real-time event frame
    WS-->>FE: WS Message frame (Step 6 pgvector Indexing Completed)

    AG->>AG: Agent 7: Gap analysis & methodology matrix
    AG->>Redis: PUBLISH review:101:events {event: "checkpoint_update", step: 7}
    Redis-->>WS: Push real-time event frame
    WS-->>FE: WS Message frame (Step 7 Gap Analysis Completed)

    AG->>AG: Agent 8: Verify citations against real DOIs
    AG->>Redis: PUBLISH review:101:events {event: "checkpoint_update", step: 8}
    Redis-->>WS: Push real-time event frame
    WS-->>FE: WS Message frame (Step 8 Anti-Hallucination Completed)

    AG->>AG: Agent 9: Synthesize structured Pydantic review JSON
    AG->>DB: UPDATE literature_reviews SET synthesized_review = JSON, status = "completed"
    AG->>Redis: PUBLISH review:101:events {event: "checkpoint_update", step: 9, status: "completed"}
    Redis-->>WS: Push final completion event
    deactivate Redis
    WS-->>FE: WS Message frame (Step 9 Review Synthesized)
    deactivate WS
    FE-->>User: Render Full Literature Review Dashboard on /review/101
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `ws://.../api/v1/ws/reviews/{id}` | WebSocket event streaming endpoint | [backend/app/api/v1/ws.py](../../backend/app/api/v1/ws.py) |
| `review:{id}:events` | Redis Pub/Sub event channel | [backend/app/services/redis_service.py](../../backend/app/services/redis_service.py) |
| `store_paper_chunks()` | RAG passage embedding generator (384D) | [backend/app/services/vector_service.py](../../backend/app/services/vector_service.py#L140) |

---

## 5. Agent Audit Timeline & PDF Section Modal Data Fetching

Sequence showing user interactions with the agent audit timeline and PDF section popup modal.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL DB

    User->>FE: Clicks "View Audit Timeline" on /review/101
    activate FE
    FE->>API: GET /api/v1/reviews/101/audit
    activate API
    API->>DB: SELECT * FROM review_logs WHERE review_id = 101 ORDER BY timestamp ASC
    activate DB
    DB-->>API: List of bounded agent audit records
    deactivate DB
    API-->>FE: HTTP 200 OK List[{step, agent_name, summary, timestamp}]
    deactivate API
    FE-->>User: Render Agent Audit Timeline with step logs
    deactivate FE

    User->>FE: Clicks "View Extracted Sections" on Paper Card
    activate FE
    FE->>API: GET /api/v1/reviews/101
    activate API
    API->>DB: SELECT paper.sections FROM papers WHERE review_id = 101 AND is_approved = true
    activate DB
    DB-->>API: Approved paper section dictionary JSON
    deactivate DB
    API-->>FE: HTTP 200 OK with parsed sections payload (Methods, Results, Limitations)
    deactivate API
    FE-->>User: Open ExpandedPaperModal with collapsible section tabs
    deactivate FE
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `GET /api/v1/reviews/{id}/audit` | Agent audit timeline endpoint | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `download_and_extract_pdf()` | PDF section parser | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py) |
| `review_logs` | Audit & checkpoint log table | [backend/app/models/log.py](../../backend/app/models/log.py) |

---

## 6. Past Reviews Listing & Detail Retrieval

Sequence showing retrieval of historical review sessions on `/dashboard?tab=history` and loading detailed reports on `/review/101`.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL DB

    User->>FE: Navigates to /dashboard?tab=history
    activate FE
    FE->>API: GET /api/v1/reviews/ (Authorization: Bearer JWT)
    activate API
    API->>DB: SELECT id, user_query, status, created_at FROM literature_reviews WHERE user_id = ?
    activate DB
    DB-->>API: List of literature review summaries
    deactivate DB
    API-->>FE: HTTP 200 OK List[{id: 101, user_query: "AI Radiology", status: "completed"}]
    deactivate API
    FE-->>User: Render Past Reviews Grid on /dashboard
    deactivate FE

    User->>FE: Clicks on Review Card #101
    activate FE
    FE->>API: GET /api/v1/reviews/101
    activate API
    API->>DB: SELECT * FROM literature_reviews WHERE id = 101 AND user_id = ?
    activate DB
    DB-->>API: Full literature review record with synthesized_review JSON
    deactivate DB
    API-->>FE: HTTP 200 OK with review payload and synthesized_review JSON
    deactivate API
    FE-->>User: Render Detailed Review Dashboard on /review/101
    deactivate FE
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `GET /api/v1/reviews/` | List user reviews endpoint | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `GET /api/v1/reviews/{id}` | Review detail endpoint | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `Dashboard.tsx` | Dashboard route view | [frontend/src/pages/Dashboard.tsx](../../frontend/src/pages/Dashboard.tsx) |

---

## 7. PDF Export, RAG Chat & Citation Knowledge Graph Flow

Sequence showing ReportLab S3-cached PDF export, `pgvector` RAG chat Q&A, and D3.js citation knowledge graph retrieval.

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant FE as React Frontend
    participant API as FastAPI Router
    participant DB as PostgreSQL + pgvector
    participant S3 as AWS S3

    User->>FE: Clicks "Export PDF" on /review/101
    activate FE
    FE->>API: GET /api/v1/reviews/101/export
    activate API
    API->>S3: Check cached PDF key
    alt S3 Cache Miss
        API->>API: Compile ReportLab PDF bytes
        API->>S3: Upload PDF to S3
    end
    API-->>FE: HTTP 307 Presigned S3 URL redirect
    deactivate API
    FE-->>User: Download compiled PDF report
    deactivate FE

    User->>FE: Asks follow-up question in ReviewChat
    activate FE
    FE->>API: POST /api/v1/reviews/101/chat {message}
    activate API
    API->>DB: Similarity search in pgvector paper_chunks
    DB-->>API: Top-k relevant paper chunks
    API-->>FE: HTTP 200 OK {answer (Markdown/KaTeX), sources}
    deactivate API
    FE-->>User: Render grounded answer & citation source chips
    deactivate FE

    User->>FE: Switches to Knowledge Graph tab on /review/101
    activate FE
    FE->>API: GET /api/v1/reviews/101/graph
    activate API
    API-->>FE: HTTP 200 OK {nodes, links (thematic_similarity, co_authorship)}
    deactivate API
    FE-->>User: Render interactive D3.js CitationKnowledgeGraph
    deactivate FE
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `GET /api/v1/reviews/{id}/export` | ReportLab PDF export & S3 cache route | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `POST /api/v1/reviews/{id}/chat` | `pgvector` RAG chat endpoint | [backend/app/services/chat_service.py](../../backend/app/services/chat_service.py) |
| `GET /api/v1/reviews/{id}/graph` | Citation knowledge graph endpoint | [backend/app/services/graph_service.py](../../backend/app/services/graph_service.py) |
