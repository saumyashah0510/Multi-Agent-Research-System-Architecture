# State Diagrams

This document contains state transition diagrams for literature review session lifecycles, LangGraph multi-agent pipeline execution, WebSocket connection streaming, user authentication/OAuth, and PDF export & S3 caching.

## 📌 Table of Contents
1. [1. Literature Review Session Lifecycle State](#1-literature-review-session-lifecycle-state)
2. [2. LangGraph Multi-Agent Pipeline Execution State](#2-langgraph-multi-agent-pipeline-execution-state)
3. [3. WebSocket Connection & Real-Time Event Streaming State](#3-websocket-connection--real-time-event-streaming-state)
4. [4. User Authentication & OAuth 2.0 Session Security State](#4-user-authentication--oauth-20-session-security-state)
5. [5. PDF Report Export & S3 Cache State](#5-pdf-report-export--s3-cache-state)

---

## 1. Literature Review Session Lifecycle State

State machine depicting the lifecycle transitions of a `LiteratureReview` session record from prompt submission to synthesis completion or failure.

```mermaid
stateDiagram-v2
    [*] --> Pending : Submit query prompt
    Pending --> Running : Start graph execution
    Running --> UserApprovalPending : Agent 3 screening complete

    state choice_user <<choice>>
    UserApprovalPending --> choice_user : User UI Action

    choice_user --> SearchingMore : Find more papers selected
    SearchingMore --> Running : Re-execute search

    choice_user --> Approved : Approve and continue selected
    Approved --> Processing : Redirect to review detail page

    Processing --> Completed : Agent 9 completes JSON synthesis
    Running --> Failed : Unhandled LLM or API Exception
    Processing --> Failed : Unhandled PDF or RAG Exception
    Failed --> Processing : POST /api/v1/reviews/{id}/retry (Checkpoint resume)

    Completed --> [*]
    Failed --> [*]
```

| State | Meaning | Code reference (file path) |
|---|---|---|
| `Pending` | Initial DB record created upon query submission | [backend/app/models/review.py](../../backend/app/models/review.py) |
| `Running` | Search and abstract screening pipeline active | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `UserApprovalPending` | Graph interrupted waiting for paper selection | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `SearchingMore` | Re-entering search loop for expanded papers | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |
| `Approved` | Papers approved and transition authorized | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `Processing` | PDF extraction, RAG indexing, and report synthesis active | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py) |
| `Completed` | Final structured review report stored in DB | [backend/app/models/review.py](../../backend/app/models/review.py) |
| `Failed` | Error state (recoverable via `POST /retry` from checkpoint) | [backend/app/models/review.py](../../backend/app/models/review.py) |

---

## 2. LangGraph Multi-Agent Pipeline Execution State

State machine depicting execution flow across the 9 specialized agents in the LangGraph graph memory.

```mermaid
stateDiagram-v2
    [*] --> Idle

    Idle --> Agent1_QueryExpansion : Graph start
    Agent1_QueryExpansion --> Agent2_MultiSearch : Search queries generated
    Agent2_MultiSearch --> Agent3_Screening : Discovered papers saved
    Agent3_Screening --> Agent4_HumanInterrupt : Screened papers sorted

    state choice_interrupt <<choice>>
    Agent4_HumanInterrupt --> choice_interrupt : Graph interrupt at Checkpoint 4

    choice_interrupt --> Agent1_QueryExpansion : Find more papers decision
    choice_interrupt --> Agent5_PDFExtraction : Continue decision

    Agent5_PDFExtraction --> Agent6_VectorRAG : PDF contents extracted
    Agent6_VectorRAG --> Agent7_GapAnalysis : Embeddings stored in pgvector
    Agent7_GapAnalysis --> Agent8_CitationVerification : Methodology matrix and gaps ready
    Agent8_CitationVerification --> Agent9_SynthesisReport : Verified references confirmed
    Agent9_SynthesisReport --> GraphCompleted : Synthesized JSON review report emitted

    GraphCompleted --> [*]
```

| State | Meaning | Code reference (file path) |
|---|---|---|
| `Idle` | Orchestrator awaiting execution request | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py#L4) |
| `Agent1_QueryExpansion` | Generating sub-queries & target domains | [backend/app/agents/state.py](../../backend/app/agents/state.py) |
| `Agent2_MultiSearch` | Querying ArXiv, PubMed, OpenAlex & deduplicating | [backend/app/services/search_service.py](../../backend/app/services/search_service.py#L356) |
| `Agent3_Screening` | Evaluating Gemini LLM relevance scores (>= 0.6) | [backend/app/agents/nodes/screening_node.py](../../backend/app/agents/nodes/screening_node.py) |
| `Agent4_HumanInterrupt` | LangGraph human-in-the-loop pause node | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |
| `Agent5_PDFExtraction` | Downloading open-access PDFs & parsing sections | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py#L185) |
| `Agent6_VectorRAG` | 500-token chunking & 384D pgvector embedding | [backend/app/services/vector_service.py](../../backend/app/services/vector_service.py#L140) |
| `Agent7_GapAnalysis` | Semantic search for experimental paradigms & gaps | [backend/app/agents/state.py](../../backend/app/agents/state.py) |
| `Agent8_CitationVerification` | Cross-checking DOIs against OpenAlex & Crossref | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `Agent9_SynthesisReport` | Generating final Pydantic JSON review report | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `GraphCompleted` | Pipeline execution terminated cleanly | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |

---

## 3. WebSocket Connection & Real-Time Event Streaming State

Client-side WebSocket connection lifecycle state machine for streaming live progress updates.

```mermaid
stateDiagram-v2
    [*] --> Disconnected

    Disconnected --> Connecting : Mount review detail page
    Connecting --> Connected : WebSocket handshake successful
    Connecting --> Reconnecting : Handshake error or timeout

    Connected --> StreamingEvents : Redis PubSub event received
    StreamingEvents --> StreamingEvents : Next checkpoint event received

    StreamingEvents --> Reconnecting : Network connection drop
    Reconnecting --> Connecting : Backoff timer expires

    StreamingEvents --> Closed : Review status completed or unmount
    Closed --> [*]
```

| State | Meaning | Code reference (file path) |
|---|---|---|
| `Disconnected` | No active WebSocket socket connection | [frontend/src/pages/ReviewDetail.tsx](../../frontend/src/pages/ReviewDetail.tsx) |
| `Connecting` | Initiating TCP handshake with `ws://.../api/v1/ws/reviews/{id}` | [frontend/src/hooks/useReviewWebSocket.ts](../../frontend/src/hooks/useReviewWebSocket.ts) |
| `Connected` | WebSocket channel established and ready | [backend/app/services/redis_service.py](../../backend/app/services/redis_service.py) |
| `StreamingEvents` | Receiving real-time checkpoint_update JSON frames | [backend/app/services/redis_service.py](../../backend/app/services/redis_service.py#L59) |
| `Reconnecting` | Attempting automatic socket reconnection with exponential backoff | [frontend/src/pages/ReviewDetail.tsx](../../frontend/src/pages/ReviewDetail.tsx) |
| `Closed` | Socket connection gracefully terminated | [frontend/src/pages/ReviewDetail.tsx](../../frontend/src/pages/ReviewDetail.tsx) |

---

## 4. User Authentication & OAuth 2.0 Session Security State

User authentication state machine managing email/password JWT login, Google/GitHub OAuth 2.0 code exchange, and authorization header injection.

```mermaid
stateDiagram-v2
    [*] --> Unauthenticated

    Unauthenticated --> Registering : User submits signup form (/signup)
    Unauthenticated --> Authenticating : User submits login form (/login)
    Unauthenticated --> OAuthCallback : Google/GitHub OAuth redirect (/auth/callback)

    Registering --> Authenticated : Password hashed (bcrypt) and JWT returned
    Authenticating --> Authenticated : Password verified and JWT returned
    OAuthCallback --> Authenticated : OAuth code exchanged and JWT returned

    Authenticated --> ActiveSession : Token saved in browser localStorage
    ActiveSession --> ActiveSession : API requests include Authorization Bearer header

    ActiveSession --> TokenExpired : HTTP 401 Unauthorized response
    ActiveSession --> Unauthenticated : User clicks Logout button

    TokenExpired --> Unauthenticated : Clear token and redirect to /login
```

| State | Meaning | Code reference (file path) |
|---|---|---|
| `Unauthenticated` | No JWT token stored in localStorage | [frontend/src/context/AuthContext.tsx](../../frontend/src/context/AuthContext.tsx) |
| `Registering` | Submitting new user credentials (`POST /api/v1/auth/register`) | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `Authenticating` | Validating user credentials (`POST /api/v1/auth/login`) | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `OAuthCallback` | Exchanging OAuth code (`POST /api/v1/auth/google` or `/github`) | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `ActiveSession` | Bearer token automatically attached to all API requests | [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts) |
| `TokenExpired` | Session token invalid or expired (`HTTP 401`) | [frontend/src/components/auth/ProtectedRoute.tsx](../../frontend/src/components/auth/ProtectedRoute.tsx) |

---

## 5. PDF Report Export & S3 Cache State

State machine depicting ReportLab PDF report generation, AWS S3 caching, and presigned download delivery.

```mermaid
stateDiagram-v2
    [*] --> Idle

    Idle --> CheckingS3Cache : User clicks Export PDF (GET /api/v1/reviews/{id}/export)
    CheckingS3Cache --> CacheHitRedirect : Existing S3 PDF object found
    CheckingS3Cache --> GeneratingPDF : S3 cache miss -> Compile ReportLab PDF

    GeneratingPDF --> UploadingToS3 : PDF bytes generated
    UploadingToS3 --> CacheHitRedirect : Uploaded to S3 exports prefix

    CacheHitRedirect --> DownloadTriggered : Return presigned S3 URL redirect
    DownloadTriggered --> [*]
```

| State | Meaning | Code reference (file path) |
|---|---|---|
| `Idle` | Completed synthesis report rendered on `/review/:reviewId` | [frontend/src/pages/ReviewDetail.tsx](../../frontend/src/pages/ReviewDetail.tsx) |
| `CheckingS3Cache` | Checking AWS S3 for cached review PDF | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `GeneratingPDF` | Compiling structured ReportLab PDF from synthesis JSON | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `UploadingToS3` | Storing compiled PDF in AWS S3 bucket | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `CacheHitRedirect` | Returning presigned S3 URL (`GET /api/v1/reviews/{id}/export`) | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
