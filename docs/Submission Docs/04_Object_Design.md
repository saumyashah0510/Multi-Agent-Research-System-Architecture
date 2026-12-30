# 04. Object Design

## Table of Contents
1. [Object-Oriented & Modular Overview](#1-object-oriented--modular-overview)
2. [Database Domain Models (`backend/app/models/`)](#2-database-domain-models-backendappmodels)
3. [LangGraph State, Nodes & Checkpointer (`backend/app/agents/`)](#3-langgraph-state-nodes--checkpointer-backendappagents)
4. [Backend Service & Core Classes (`backend/app/services/` & `core/`)](#4-backend-service--core-classes-backendappservices--core)
5. [Pydantic Schemas & DTOs (`backend/app/schemas/`)](#5-pydantic-schemas--dtos-backendappschemas)
6. [Frontend Objects, Context & Hooks (`frontend/src/`)](#6-frontend-objects-context--hooks-frontendsrc)
7. [Design Patterns Applied](#7-design-patterns-applied)

---

## 1. Object-Oriented & Modular Overview

Scholaris separates responsibilities across five object layers:
1. **ORM Domain Models** (`SQLAlchemy` mapped classes) representing persistent database entities.
2. **Graph State & Checkpointer Objects** (`AgentState` TypedDict + `LazyPostgresSaver`) managing multi-agent memory and Neon state persistence.
3. **Service & Infrastructure Classes** (`AuthService`, `OAuthService`, `AuditService`, `CitationGraphService`, `RateLimiter`, `Settings`) encapsulating business logic and external integrations.
4. **Pydantic DTOs** enforcing strict input/output validation across REST endpoints and LLM structured JSON responses.
5. **Frontend Context, Hooks & Components** managing client auth state, WebSocket streams, D3 simulations, and Markdown/KaTeX rendering.

---

## 2. Database Domain Models (`backend/app/models/`)

| Class | Source File | Key Attributes | Relationships & Role |
| :--- | :--- | :--- | :--- |
| **`User`** | `models/user.py` | `id`, `email`, `hashed_password`, `name`, `avatar_url`, `oauth_provider`, `oauth_subject`, `is_active`, `created_at` | `reviews: List[LiteratureReview]`. Stores local and OAuth-linked researcher accounts. |
| **`ReviewStatus`** | `models/review.py` | Enum values: `pending`, `query_expansion`, `paper_discovery`, `screening`, `awaiting_user_input`, `pdf_extraction`, `vector_embedding`, `gap_analysis`, `citation_verification`, `report_synthesis`, `completed`, `failed` | Canonical lifecycle state enum shared across DB, API, and frontend. |
| **`LiteratureReview`** | `models/review.py` | `id`, `user_id` (FK), `user_query`, `status`, `synthesized_review` (JSON), `created_at` | `user`, `papers`, `review_logs`. Root aggregate for a single review run. |
| **`Paper`** | `models/paper.py` | `id`, `review_id` (FK), `title`, `authors` (JSON), `abstract`, `published_year`, `arxiv_id`, `doi`, `pubmed_id`, `pdf_url`, `sections` (JSON), `source`, `relevance_score`, `is_approved` | `review`, `chunks: List[PaperChunk]`. Stores discovered/screened paper metadata and extracted PDF sections. |
| **`PaperChunk`** | `models/chunk.py` | `id`, `paper_id` (FK), `chunk_index`, `section_name`, `content`, `embedding` (`Vector(384)`), `created_at` | `paper`. Stores 384D `all-MiniLM-L6-v2` embeddings for `pgvector` cosine similarity search. |
| **`ReviewLog`** | `models/log.py` | `id`, `review_id` (FK), `agent_name`, `message`, `status`, `payload` (JSON), `created_at` | `review`. Persists chronological agent milestones queried by `/audit`. |

---

## 3. LangGraph State, Nodes & Checkpointer (`backend/app/agents/`)

### 3.1 `AgentState` (`agents/state.py`)
Shared `TypedDict` passed across all 9 LangGraph nodes:
- **Inputs & Routing:** `user_query`, `review_id`, `citation_format`, `max_papers`, `target_domains`, `search_queries`
- **Discovery & Screening:** `discovered_papers` (`Annotated[List[dict], add]`), `screened_papers`
- **Human-in-the-Loop:** `approved_papers`, `user_decision` (`"continue"` or `"find_more"`)
- **Downstream & Synthesis:** `extracted_pdf_contents`, `methodology_matrix`, `research_gaps`, `verified_references`, `synthesized_review`, `current_step`

### 3.2 `LazyPostgresSaver` (`agents/checkpointer.py`)
Inherits from LangGraph's `BaseCheckpointSaver`:
- **Attributes:** `_pool` (`AsyncConnectionPool`), `_saver` (`AsyncPostgresSaver`), `_memory` (`MemorySaver`), `_pg_threads: set[str]`, `_memory_threads: set[str]`, `_thread_locks: dict[str, asyncio.Lock]`
- **Key Methods:**
  - `_connect()` — lazily opens the Neon pool (`10s` open timeout, `15s` `saver.setup()` timeout) with a `30s` cooldown on failures.
  - `_run(config, op, *args)` — serializes first-time backend selection per `thread_id` and pins threads to either PostgreSQL or `MemorySaver`.
  - `aget_tuple(config)`, `alist(config)`, `aput(...)`, `aput_writes(...)`, `adelete_thread(thread_id)` — async checkpoint API consumed by LangGraph.
  - `get_checkpointer()` — synchronous factory returning a module-safe `LazyPostgresSaver` instance.

### 3.3 Agent Node Contracts (`agents/nodes/`)

| Node Function | File | Primary Input(s) | Output State Mutation |
| :--- | :--- | :--- | :--- |
| `query_expansion_node` | `query_expansion_node.py` | `user_query` | `target_domains`, `search_queries` |
| `discovery_node` | `discovery_node.py` | `search_queries`, `max_papers` | `discovered_papers` |
| `screening_node` | `screening_node.py` | `discovered_papers`, `user_query` | `screened_papers` |
| `human_interrupt_node` | `human_interrupt_node.py` | `screened_papers`, `approved_papers` | `approved_papers`, `user_decision` |
| `pdf_extractor_node` | `pdf_extractor_node.py` | `approved_papers` | `extracted_pdf_contents` |
| `vector_embedding_node` | `vector_embedding_node.py` | `extracted_pdf_contents`, `approved_papers` | Persists `PaperChunk` rows in DB |
| `gap_analysis_node` | `gap_analysis_node.py` | `extracted_pdf_contents`, `approved_papers` | `methodology_matrix`, `research_gaps` |
| `citation_verification_node` | `citation_verifier_node.py` | `extracted_pdf_contents`, `approved_papers` | `verified_references` |
| `report_synthesis_node` | `report_synthesis_node.py` | `approved_papers`, `methodology_matrix`, `research_gaps`, `verified_references` | `synthesized_review` |

---

## 4. Backend Service & Core Classes (`backend/app/services/` & `core/`)

| Class / Module | Key Methods / Responsibilities |
| :--- | :--- |
| **`AuthService`** (`services/auth_service.py`) | `register_user(db, payload)`, `authenticate_user(db, email, password)`. Handles duplicate email checks, `bcrypt` hashing, and credential verification. |
| **`OAuthService`** (`services/oauth_service.py`) | `verify_google_credential(credential)`, `exchange_google_code(code, redirect_uri)`, `exchange_github_code(code)`, `authenticate_or_register_oauth_user(db, profile)`. |
| **`AuditService`** (`services/audit_service.py`) | `record_review_event(...)`, `get_review_audit_timeline(db, review_id)`. |
| **`CitationGraphService`** (`services/graph_service.py`) | `build_citation_graph(db, review_id)`. Computes nodes, degree metrics, `thematic_similarity` & `co_authorship` edges, and enforces a 70-node / HTTP `413` guard. |
| **`RateLimiter`** (`core/rate_limit.py`) | `__init__(times, seconds, key_prefix)`, `__call__(request, response)`. Executes atomic Redis Lua sliding-window check with rightmost `X-Forwarded-For` IP extraction and fail-open handling. |
| **`Settings`** (`core/config.py`) | `Pydantic BaseSettings` exposing `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`, OAuth secrets, `gemini_model_candidates`, `groq_model_candidates`. |
| **`search_service.py`** | `search_academic_papers()`, `_search_arxiv()`, `_search_arxiv_via_openalex()`, `_search_pubmed()`, `_search_crossref()`, `_reconstruct_openalex_abstract()`. |
| **`pdf_service.py`** | `download_and_extract_pdf()`, `get_pdf_from_s3()`, `cache_pdf_to_s3()`, `_extract_sections()` with categorized S3 keys (`papers/arxiv/...`, `papers/pubmed/...`, `papers/dois/...`, `papers/titles/...`). |
| **`vector_service.py`** | `generate_embedding()`, `chunk_text()`, `store_paper_chunks()`, `similarity_search()`. |
| **`chat_service.py`** | `answer_review_question()` — embeds question, queries `paper_chunks`, cascades Gemini models (`gemini-3.1-flash-lite` $\rightarrow$ `gemini-2.5-flash`). |
| **`export_service.py`** | Compiles `synthesized_review` into ReportLab PDF, caches at `exports/literature_review_{id}.pdf` in S3, and generates presigned redirect URL. |
| **`groq_service.py`** | `call_groq_structured()` — fallback structured JSON inference via Groq Cloud models. |
| **`redis_service.py`** | `get_redis_client()`, `get_cached_query()`, `set_cached_query()`, `publish_review_event()`, `check_redis_connection()`. |

---

## 5. Pydantic Schemas & DTOs (`backend/app/schemas/`)

| Schema Group | Key Classes | Purpose |
| :--- | :--- | :--- |
| **Auth & OAuth** | `UserRegisterRequest`, `UserLoginRequest`, `TokenResponse`, `UserResponse`, `GoogleAuthRequest`, `GitHubAuthRequest`, `OAuthUserProfile` | Validates registration, login, JWT payloads, and normalized social profiles. |
| **Review & Approval** | `ReviewCreateRequest`, `ReviewApprovalRequest`, `ChatRequest`, `ChatResponse` | Validates review submission, paper approval decisions (`continue` / `find_more`), and RAG chat Q&A. |
| **Audit & Graph** | `ReviewLogItem`, `ReviewAuditTimelineResponse`, `GraphNode`, `GraphEdge`, `CitationGraphResponse` | Serializes `review_logs` timeline items and D3-compatible graph nodes/edges. |
| **Synthesis Output** | `SynthesizedReview`, `ThematicCluster`, `MethodologyRow`, `ResearchGap`, `ReferenceItem` | Enforces structured JSON output (`title`, `executive_summary`, `thematic_clusters`, `methodology_matrix`, `research_gaps`, `conclusion`, `references`). |

---

## 6. Frontend Objects, Context & Hooks (`frontend/src/`)

| Object / Module | Type | Responsibilities |
| :--- | :--- | :--- |
| **`AuthContext`** (`context/AuthContext.tsx`) | React Context | Holds `user`, `token`, `isAuthenticated`; exposes `login`, `register`, `setSession`, `logout`; persists token in `localStorage`. |
| **`useDownstreamWebSocket`** (`hooks/useDownstreamWebSocket.ts`) | Custom Hook | Connects to `ws://.../api/v1/ws/reviews/{id}`, parses stage frames, and updates `DownstreamProgress`. |
| **`api.ts`** (`lib/api.ts`) | API Client | `getApiBaseUrl()`, `createReviewTask()`, `getReviewStatus()`, `submitHumanDecision()`, `retryReviewPipeline()`, `getReviewGraph()`, `sendReviewChatMessage()`, `getReviewPdfDownloadUrl()`. |
| **`CitationKnowledgeGraph`** (`components/graph/`) | React + D3 | Runs `d3.forceSimulation`, renders `thematic_similarity` and `co_authorship` edges, supports zoom/pan, node drag, neutral isolated nodes, and detail inspection. |
| **`ReviewChat` & `ChatMarkdown`** (`components/chat/`) | React Components | Sends RAG questions and renders responses with GFM tables and KaTeX math (`remark-math` + `rehype-katex`). |
| **`RetryBanner`** (`components/pipeline/`) | React Component | Displays failed stage/error details and triggers `POST /api/v1/reviews/{id}/retry`. |
| **`SynthesisReportViewer`** (`components/dashboard/`) | React Component | Renders structured report tabs and provides `formatReportAsMarkdown()` for Markdown copy/export. |

---

## 7. Design Patterns Applied

| Pattern | Where Used | Purpose |
| :--- | :--- | :--- |
| **Factory Pattern** | `get_checkpointer()` | Safely constructs the `LazyPostgresSaver` instance without requiring an active event loop at import time. |
| **Lazy Proxy & Thread Pinning** | `LazyPostgresSaver` | Defers Neon connection pool creation until first async call and pins each `thread_id` to PostgreSQL or `MemorySaver` so state never splits mid-run. |
| **Fallback Cascade / Strategy** | `search_service.py`, `pdf_service.py`, LLM nodes | Automatically degrades gracefully: `export.arxiv.org` `403` $\rightarrow$ OpenAlex; multi-source PDF (`S3` $\rightarrow$ `ArXiv/PMC/Unpaywall/OpenAlex/HTML`); Gemini $\rightarrow$ Groq. |
| **Observer (Pub/Sub)** | `redis_service.py` + `ws.py` + `useDownstreamWebSocket` | Decouples LangGraph background nodes from connected browser clients via Redis channel `review:{id}:events`. |
| **Dependency Injection** | FastAPI `Depends(...)` (`get_db`, `get_current_active_user`, `RateLimiter`) | Injects async DB sessions, auth context, and rate-limit guards cleanly per route. |
