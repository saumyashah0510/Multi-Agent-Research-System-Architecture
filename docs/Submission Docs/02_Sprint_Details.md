# 02. Sprint Details (Sprints 1, 2 & 3)

## Table of Contents
1. [Sprint Summary Overview](#1-sprint-summary-overview)
2. [Sprint 1 — Foundation, Core Services & Early UI](#2-sprint-1--foundation-core-services--early-ui)
   - [2.1 Sprint 1 Sequence Diagram](#21-sprint-1-sequence-diagram)
   - [2.2 Sprint 1 Class Diagram](#22-sprint-1-class-diagram)
3. [Sprint 2 — 9-Agent Pipeline, Streaming, Chat & PDF Export](#3-sprint-2--9-agent-pipeline-streaming-chat--pdf-export)
   - [3.1 Sprint 2 Sequence Diagram](#31-sprint-2-sequence-diagram)
   - [3.2 Sprint 2 Class Diagram](#32-sprint-2-class-diagram)
4. [Sprint 3 — Auth, Rate Limiting, Checkpointer, Retry, Audit & Knowledge Graph](#4-sprint-3--auth-rate-limiting-checkpointer-retry-audit--knowledge-graph)
   - [4.1 Sprint 3 Sequence Diagram](#41-sprint-3-sequence-diagram)
   - [4.2 Sprint 3 Class Diagram](#42-sprint-3-class-diagram)

---

## 1. Sprint Summary Overview

| Sprint | Focus Area | Key Implemented Deliverables |
| :--- | :--- | :--- |
| **Sprint 1** | Foundation, Infrastructure & Core Services | FastAPI app & `/api/v1/health`, Neon PostgreSQL + `pgvector` ORM models, Redis query cache, multi-source academic search (ArXiv, PubMed, Crossref), PDF extraction, `pgvector` chunking/embeddings, Docker/Terraform/CI-CD, base React/Vite UI (`ResearchInput`, `PaperGrid`). |
| **Sprint 2** | 9-Agent Pipeline, Streaming, Chat & Export | LangGraph 9-node `StateGraph`, input/SSRF guardrails, Groq LLM fallback, Human-in-the-loop `continue`/`find_more` loop, categorized S3 PDF caching (`papers/arxiv/...`, `papers/pubmed/...`, `papers/dois/...`, `papers/titles/...`), WebSocket + Redis Pub/Sub streaming, RAG Chat (`/chat`), ReportLab PDF export (`/export`), `DownstreamProgress`, `SynthesisReportViewer`, `MethodologyMatrix`, `ReviewChat`. |
| **Sprint 3** | Auth, Resiliency, Audit & Knowledge Graph | JWT Auth & Google/GitHub OAuth, multi-tenant `_check_review_access`, Redis Lua sliding-window `RateLimiter`, Neon `LazyPostgresSaver` checkpointer + `POST /retry` (`RetryBanner`), `AuditService` + `review_logs` (`/audit`), `CitationGraphService` (`/graph`) + D3.js `CitationKnowledgeGraph`, responsive layout, `ChatMarkdown`, `vite.config.ts` `envDir` fix, OpenAlex ArXiv `403` fallback. |

---

## 2. Sprint 1 — Foundation, Core Services & Early UI

### Sprint Goal & Deliverables
Establish the cloud-ready repository foundation, automated CI/CD gatekeepers (`ruff`, `black`, `bandit`, `pytest`), Terraform AWS provisioning, database schema, Redis caching, academic search/PDF/vector services, and the initial React/Vite research input and paper selection UI.

| Component | Implemented Artifacts |
| :--- | :--- |
| **API & Health** | `backend/app/main.py`, `backend/app/api/v1/health.py` (`GET /api/v1/health`) |
| **Database & Models** | `User`, `LiteratureReview`, `Paper`, `PaperChunk`, `ReviewLog` |
| **Core Services** | `redis_service.py`, `search_service.py`, `pdf_service.py`, `vector_service.py` |
| **Frontend Base** | `Home`, `Dashboard`, `ResearchInput`, `PaperSummaryCard`, `paper-grid.tsx` |
| **DevOps & IaC** | `Dockerfile` (backend/frontend), `docker-compose.yml`, `terraform/main.tf`, `ci.yml`, `deploy.yml` |

### 2.1 Sprint 1 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant UI as React UI
    participant API as FastAPI
    participant Redis as Upstash Redis
    participant Search as SearchService
    participant DB as Neon PostgreSQL

    User->>UI: Enter research query
    UI->>API: GET /api/v1/health
    API->>DB: Check PostgreSQL connection
    API->>Redis: PING Redis
    API-->>UI: 200 healthy

    User->>UI: Submit query
    UI->>API: POST /api/v1/reviews/
    API->>DB: Insert LiteratureReview
    API->>Redis: get_cached_query(key)
    alt Cache Hit
        Redis-->>API: Return cached papers
    else Cache Miss
        API->>Search: search_academic_papers()
        Search-->>API: Deduplicated papers (ArXiv/PubMed/Crossref)
        API->>Redis: set_cached_query(key, papers, 3600s)
    end
    API->>DB: Store Paper records
    API-->>UI: Return screened candidates
```

### 2.2 Sprint 1 Class Diagram

```mermaid
classDiagram
    class User {
        +int id
        +str email
        +str hashed_password
        +bool is_active
        +datetime created_at
    }

    class LiteratureReview {
        +int id
        +str user_query
        +str status
        +dict synthesized_review
        +int user_id
        +datetime created_at
    }

    class Paper {
        +int id
        +int review_id
        +str title
        +list authors
        +str abstract
        +str arxiv_id
        +str doi
        +str pubmed_id
        +str pdf_url
        +dict sections
        +float relevance_score
        +bool is_approved
    }

    class PaperChunk {
        +int id
        +int paper_id
        +int chunk_index
        +str section_name
        +str content
        +Vector embedding
    }

    class SearchService {
        +search_academic_papers(query, max_results, sources)
        -_search_arxiv(client, query, max_results)
        -_search_pubmed(client, query, max_results)
        -_search_crossref(client, query, max_results)
    }

    class RedisService {
        +get_redis_client()
        +get_cached_query(key, as_json)
        +set_cached_query(key, value, expire_seconds)
        +check_redis_connection()
    }

    class VectorService {
        +generate_embedding(text)
        +chunk_text(text)
        +store_paper_chunks(db, paper_id, sections)
        +similarity_search(db, review_id, query)
    }

    User "1" --> "*" LiteratureReview : owns
    LiteratureReview "1" --> "*" Paper : contains
    Paper "1" --> "*" PaperChunk : chunks
    SearchService ..> RedisService : caches
    VectorService ..> PaperChunk : stores
```

---

## 3. Sprint 2 — 9-Agent Pipeline, Streaming, Chat & PDF Export

### Sprint Goal & Deliverables
Connect all 9 LangGraph agents into an end-to-end human-in-the-loop workflow with real-time WebSocket progress streaming, multi-source PDF resolution + AWS S3 caching, Groq LLM fallback, RAG Q&A chat, and ReportLab PDF export.

| Component | Implemented Artifacts |
| :--- | :--- |
| **LangGraph Orchestrator** | `orchestrator.py`, `state.py` (`AgentState`), 9 nodes (`query_expansion` $\rightarrow$ `report_synthesis`) |
| **Safety & LLM Cascade** | `guardrails.py` (`enforce_query_guardrail`, SSRF checks), `groq_service.py` (`call_groq_structured`) |
| **PDF & S3 Storage** | `pdf_service.py` (ArXiv, PMC, Unpaywall, OpenAlex, HTML fallback; `papers/arxiv/...`, `papers/pubmed/...`, `papers/dois/...`, `papers/titles/...`) |
| **Streaming, Chat & Export** | `ws.py` (`/api/v1/ws/reviews/{id}`), `chat_service.py` (`/chat`), `export_service.py` (`/export`) |
| **Frontend Views** | `ReviewDetail`, `DownstreamProgress`, `SynthesisReportViewer`, `MethodologyMatrix`, `ReviewChat` |

### 3.1 Sprint 2 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant UI as React UI
    participant API as FastAPI
    participant Graph as LangGraph
    participant Redis as Redis PubSub
    participant S3 as AWS S3
    participant DB as Neon DB

    User->>UI: Submit topic
    UI->>API: POST /api/v1/reviews/
    API->>Graph: Run Agents 1-3
    Graph->>Redis: Publish stage_update
    Graph-->>DB: Pause at human_interrupt
    Redis-->>UI: WebSocket awaiting_user_input

    alt User clicks Find More
        User->>UI: Click Find More
        UI->>API: POST /reviews/id/approve
        API->>Graph: Resume decision=find_more
        Graph->>Graph: Loop to query_expansion
    else User approves papers
        User->>UI: Select papers & Continue
        UI->>API: POST /reviews/id/approve
        API->>Graph: Resume decision=continue
        Graph->>S3: Cache & extract PDFs (Agent 5)
        Graph->>DB: Store PaperChunk vectors (Agent 6)
        Graph->>Graph: Agents 7-9 Gap/Verify/Synthesize
        Graph->>DB: Save synthesized_review
        Redis-->>UI: WebSocket completed
    end

    User->>UI: Ask chat question
    UI->>API: POST /reviews/id/chat
    API->>DB: Vector search paper_chunks
    API-->>UI: Grounded answer + citations

    User->>UI: Export PDF
    UI->>API: GET /reviews/id/export
    API->>S3: Upload PDF & return presigned URL
    API-->>UI: 302 Redirect to S3 PDF
```

### 3.2 Sprint 2 Class Diagram

```mermaid
classDiagram
    class AgentState {
        +str user_query
        +int review_id
        +list target_domains
        +list search_queries
        +list discovered_papers
        +list screened_papers
        +list approved_papers
        +str user_decision
        +dict extracted_pdf_contents
        +list methodology_matrix
        +list research_gaps
        +list verified_references
        +dict synthesized_review
    }

    class PipelineOrchestrator {
        +build_literature_review_graph(checkpointer)
        +route_after_human_interval(state)
    }

    class SynthesizedReview {
        +str title
        +str executive_summary
        +list thematic_clusters
        +list methodology_matrix
        +list research_gaps
        +str conclusion
        +list references
    }

    class PDFService {
        +download_and_extract_pdf(paper)
        +get_pdf_from_s3(key)
        +cache_pdf_to_s3(key, data)
    }

    class ChatService {
        +answer_review_question(db, review, question)
    }

    class ExportService {
        +generate_review_pdf(review)
        +get_or_create_export_url(review)
    }

    class ReviewDetailUI {
        +DownstreamProgress progress
        +SynthesisReportViewer report
        +ReviewChat chat
    }

    PipelineOrchestrator --> AgentState : mutates
    PipelineOrchestrator ..> PDFService : Agent 5
    PipelineOrchestrator ..> SynthesizedReview : Agent 9
    ChatService ..> AgentState : queries chunks
    ExportService ..> SynthesizedReview : renders PDF
    ReviewDetailUI ..> SynthesizedReview : displays
```

---

## 4. Sprint 3 — Auth, Rate Limiting, Checkpointer, Retry, Audit & Knowledge Graph

### Sprint Goal & Deliverables
Harden the system for multi-tenant production use with JWT/OAuth authentication, Redis sliding-window rate limiting, persistent Neon LangGraph checkpointing, mid-pipeline retry, chronological audit logging, interactive D3.js knowledge graph visualization, responsive UI, chat Markdown/KaTeX rendering, and OpenAlex ArXiv fallback.

| Component | Implemented Artifacts |
| :--- | :--- |
| **Auth & OAuth** | `auth.py`, `auth_service.py`, `oauth_service.py`, `security.py`, `AuthContext.tsx`, `Login`, `Signup`, `AuthCallback`, `vite.config.ts` `envDir` fix |
| **Rate Limiting** | `rate_limit.py` (`RateLimiter`: `5/600s` create, `20/60s` chat, `X-Forwarded-For` rightmost IP, fail-open) |
| **Checkpointer & Retry** | `checkpointer.py` (`LazyPostgresSaver`, `AsyncPostgresSaver`), `POST /reviews/{id}/retry`, `RetryBanner.tsx` |
| **Audit Timeline** | `audit_service.py`, `review_logs`, `GET /reviews/{id}/audit` |
| **Knowledge Graph** | `graph_service.py` (`CitationGraphService`, `thematic_similarity` & `co_authorship` edges, 70-node cap), `GET /reviews/{id}/graph`, `CitationKnowledgeGraph.tsx` |
| **UI & Search Resilience** | Responsive layout across breakpoints, `ChatMarkdown.tsx` (KaTeX + GFM), OpenAlex `403` fallback in `search_service.py` |

### 4.1 Sprint 3 Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant UI as React UI
    participant API as FastAPI
    participant RL as Redis RateLimiter
    participant CP as Neon Checkpointer
    participant Audit as AuditService
    participant GraphSvc as CitationGraphService

    User->>UI: Login / Google or GitHub OAuth
    UI->>API: POST /api/v1/auth/login or /google or /github
    API-->>UI: JWT access_token + user

    User->>UI: Submit review
    UI->>API: POST /api/v1/reviews/ (Bearer JWT)
    API->>RL: Eval Lua sliding window
    alt Quota Exceeded
        RL-->>UI: 429 Too Many Requests
    else Allowed
        API->>CP: Save checkpoint per node
        API->>Audit: record_review_event()
    end

    Note over UI,CP: If pipeline fails mid-run
    User->>UI: Click Retry on RetryBanner
    UI->>API: POST /api/v1/reviews/id/retry
    API->>CP: aget_state(thread_id)
    API->>Audit: Log retry milestone
    API-->>UI: Resume from last checkpoint

    User->>UI: Open Knowledge Graph tab
    UI->>API: GET /api/v1/reviews/id/graph
    API->>GraphSvc: build_citation_graph(db, id)
    GraphSvc-->>UI: Nodes + thematic/co-author edges
```

### 4.2 Sprint 3 Class Diagram

```mermaid
classDiagram
    class AuthService {
        +register_user(db, payload)
        +authenticate_user(db, email, password)
    }

    class OAuthService {
        +verify_google_credential(credential)
        +exchange_google_code(code, redirect_uri)
        +exchange_github_code(code)
        +authenticate_or_register_oauth_user(db, profile)
    }

    class RateLimiter {
        +int times
        +int seconds
        +str key_prefix
        +__call__(request, response)
    }

    class LazyPostgresSaver {
        -_connect()
        +aget_tuple(config)
        +aput(config, checkpoint, metadata, new_versions)
        +aput_writes(config, writes, task_id, task_path)
    }

    class AuditService {
        +record_review_event(db, review_id, agent_name, status, message, payload)
        +get_review_audit_timeline(db, review_id)
    }

    class CitationGraphService {
        +build_citation_graph(db, review_id)
    }

    class AuthContext {
        +UserProfile user
        +str token
        +bool isAuthenticated
        +login(email, password)
        +logout()
    }

    class CitationKnowledgeGraph {
        +int reviewId
        +renderForceSimulation()
    }

    class RetryBanner {
        +int reviewId
        +str failedStage
        +onRetry()
    }

    AuthContext ..> AuthService : JWT login
    AuthContext ..> OAuthService : social login
    RateLimiter ..> LazyPostgresSaver : guards graph
    AuditService ..> LazyPostgresSaver : logs milestones
    CitationKnowledgeGraph ..> CitationGraphService : renders graph
    RetryBanner ..> LazyPostgresSaver : triggers /retry
```
