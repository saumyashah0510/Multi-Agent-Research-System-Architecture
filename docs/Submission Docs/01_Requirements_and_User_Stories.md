# 01. Requirements Specification, Use Cases & User Stories

## Table of Contents
1. [Introduction & Scope](#1-introduction--scope)
2. [Functional Requirements (FR)](#2-functional-requirements-fr)
3. [Non-Functional Requirements (NFR)](#3-non-functional-requirements-nfr)
4. [Use Case Diagram & Specifications](#4-use-case-diagram--specifications)
5. [User Stories & Acceptance Criteria](#5-user-stories--acceptance-criteria)
6. [Requirements Traceability Matrix](#6-requirements-traceability-matrix)

---

## 1. Introduction & Scope

**Scholaris** is an autonomous, human-in-the-loop multi-agent AI platform that automates academic literature reviews using **LangGraph**, **FastAPI**, **PostgreSQL (`pgvector`)**, **Redis**, **AWS S3**, and **React / Vite**.

This document defines the complete, unambiguous, and verified **Functional Requirements**, **Non-Functional Requirements**, **Use Cases**, and **User Stories** corresponding strictly to the implemented system.

---

## 2. Functional Requirements (FR)

### 2.1 Authentication & Multi-Tenant Access Control

| ID | Requirement Title | Description |
| :--- | :--- | :--- |
| **FR-01** | **Email & Password Authentication** | The system shall allow researchers to register (`POST /api/v1/auth/register`), log in (`POST /api/v1/auth/login`), and retrieve their active profile (`GET /api/v1/auth/me`) using `bcrypt`-hashed passwords and HS256 JWT bearer tokens. |
| **FR-02** | **OAuth 2.0 Social Login** | The system shall support sign-in and account linking via Google OAuth (`POST /api/v1/auth/google`, supporting both ID tokens and authorization code exchange with `.nip.io` domain handling for raw IP origins) and GitHub OAuth (`POST /api/v1/auth/github`). |
| **FR-03** | **Multi-Tenant Review Ownership** | The system shall associate created reviews with the authenticated `user_id` and enforce row-level access control (`_check_review_access`) on REST review endpoints (`GET`, `approve`, `retry`, `audit`, `graph`, `chat`, `export`), returning HTTP `403` for unauthorized access. *(Note: the WebSocket endpoint `/ws/reviews/{id}` is currently unauthenticated.)* |

### 2.2 Query Processing, Discovery & Screening

| ID | Requirement Title | Description |
| :--- | :--- | :--- |
| **FR-04** | **Input Guardrails** | The system shall validate submitted research queries (`enforce_query_guardrail`) to block empty/malformed prompts, prompt-injection patterns, and unsafe inputs before initiating the pipeline. |
| **FR-05** | **Query Expansion & Domain Classification** | Agent 1 (`query_expansion`) shall decompose the user's research topic into structured search sub-queries and classify target academic domains. |
| **FR-06** | **Multi-Source Academic Discovery & Fallback** | Agent 2 (`paper_discovery`) shall concurrently query **ArXiv**, **PubMed**, and **Crossref** via `search_academic_papers`, deduplicate results by ArXiv ID, DOI, and normalized title, and cache complete search results in Redis. If `export.arxiv.org` returns HTTP `403`, `_search_arxiv` shall automatically fall back to the OpenAlex ArXiv index (`primary_location.source.id:S4306400194`). |
| **FR-07** | **Relevance Screening & Full-Text Gatekeeper** | Agent 3 (`screening`) shall score discovered paper abstracts against the research query using the configured LLM cascade (Gemini $\rightarrow$ Groq, failing fast if both fail), retain relevant papers, and verify open-access full-text availability. |

### 2.3 Human-in-the-Loop & Downstream RAG Synthesis

| ID | Requirement Title | Description |
| :--- | :--- | :--- |
| **FR-08** | **Human-in-the-Loop Approval & Loop** | Agent 4 (`human_interrupt`) shall pause the LangGraph pipeline (`awaiting_user_input`) and present screened candidate papers in an interactive approval grid. The researcher may select papers and submit `continue` or `find_more` via `POST /api/v1/reviews/{id}/approve`. |
| **FR-09** | **Multi-Source Full-Text PDF Extraction & S3 Caching** | Agent 5 (`pdf_extraction`) shall check AWS S3 (`papers/arxiv/...`, `papers/pubmed/...`, `papers/dois/...`, `papers/titles/...`) for cached PDFs, resolve open-access PDFs/HTML (ArXiv, PubMed Central, Unpaywall, OpenAlex, direct links) with SSRF validation, parse text via PyPDF/HTML fallback, segment structured sections (*Abstract, Methods, Results, Limitations*), and upload valid PDFs to S3. |
| **FR-10** | **Vector Chunking & `pgvector` Indexing** | Agent 6 (`vector_embedding`) shall chunk extracted paper sections into passages, generate 384-dimensional embeddings locally using `all-MiniLM-L6-v2`, and store them in the `paper_chunks` PostgreSQL `pgvector` table. |
| **FR-11** | **Methodology Matrix, Gap Analysis & Citation Verification** | Agent 7 (`gap_analysis`) shall generate a comparative methodology matrix and identify research gaps from `extracted_pdf_contents` and `approved_papers`. Agent 8 (`citation_verification`) shall verify generated claims and references against `extracted_pdf_contents` and `approved_papers` metadata to prevent hallucinated citations. |
| **FR-12** | **Structured Synthesis & Report Export** | Agent 9 (`report_synthesis`) shall synthesize a structured JSON literature review (`title`, `executive_summary`, `thematic_clusters`, `methodology_matrix`, `research_gaps`, `conclusion`, `references`). Researchers shall be able to copy/export the report as **Markdown** in the UI and download a compiled **PDF** via `GET /api/v1/reviews/{id}/export` (cached in S3 with presigned redirect). |

### 2.4 Real-Time Telemetry, Resiliency & Interactive Exploration

| ID | Requirement Title | Description |
| :--- | :--- | :--- |
| **FR-13** | **Real-Time WebSocket Streaming & Audit Timeline** | The system shall broadcast stage progress frames over Redis Pub/Sub (`review:{id}:events`) to `ws://.../api/v1/ws/reviews/{id}` (currently unauthenticated) and persist milestone logs to `review_logs`, queryable via the backend-only endpoint `GET /api/v1/reviews/{id}/audit`. |
| **FR-14** | **Persistent State Checkpointing & Mid-Pipeline Retry** | The system shall snapshot LangGraph state at every node in Neon PostgreSQL (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`) via `LazyPostgresSaver`. Failed runs shall surface `RetryBanner` and resume from the last valid checkpoint via `POST /api/v1/reviews/{id}/retry`. |
| **FR-15** | **Citation Knowledge Graph & Contextual RAG Chat** | The system shall build a paper topology graph with `thematic_similarity` and `co_authorship` edges via `GET /api/v1/reviews/{id}/graph` (rendered with D3.js force simulation in the **Knowledge Graph** tab at `/review/{id}?tab=graph`) and provide a conversational Q&A assistant grounded in `paper_chunks` (`pgvector`) via `POST /api/v1/reviews/{id}/chat`. |

---

## 3. Non-Functional Requirements (NFR)

| ID | Category | Specification |
| :--- | :--- | :--- |
| **NFR-01** | **Performance & Caching** | Search responses for repeated complete queries shall be cached in Redis (`CACHE_EXPIRY = 3600s`); extracted PDFs and compiled export PDFs shall be cached in AWS S3 to eliminate redundant downloads and rendering. |
| **NFR-02** | **Real-Time Responsiveness** | Pipeline stage transitions shall be pushed asynchronously via Redis Pub/Sub and WebSockets without client HTTP polling loops, and the frontend shall render across mobile, tablet, and desktop breakpoints. |
| **NFR-03** | **Rate Limiting & Quota Protection** | Expensive endpoints shall be protected by an atomic Redis Lua sliding-window rate limiter (`5 requests / 600s` on `POST /api/v1/reviews/` and `20 requests / 60s` on `POST /api/v1/reviews/{id}/chat`), using rightmost untrusted `X-Forwarded-For` IP parsing and fail-open behavior if Redis is unreachable. |
| **NFR-04** | **Fault Tolerance & Provider Fallback** | Agents 1, 3, 7, 8, and 9 shall cascade from primary Google Gemini models (`gemini-3.1-flash-lite` $\rightarrow$ `gemini-2.5-flash`) to Groq Cloud (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`), while `/chat` cascades across configured Gemini models only (`gemini-3.1-flash-lite` $\rightarrow$ `gemini-2.5-flash`). If `export.arxiv.org` returns HTTP `403`, ArXiv search falls back to OpenAlex (`S4306400194`), and the Neon Postgres checkpointer falls back to `MemorySaver` if Neon is temporarily unreachable at startup. |
| **NFR-05** | **Security & Data Privacy** | Passwords shall be hashed with `bcrypt`; API access shall use signed HS256 JWTs; PDF/URL fetchers shall enforce SSRF protection; XML parsing shall use `defusedxml`; and user reviews shall remain isolated per `user_id`. |
| **NFR-06** | **Graph Render Guardrails** | `CitationGraphService` shall enforce a maximum node cap (`70` nodes) and HTTP `413` guard to maintain smooth browser D3.js force simulation performance. |
| **NFR-07** | **Auditability & Bounded Latency** | Audit database writes (`_safe_record_audit_event`) shall be bounded by a `5.0s` timeout and isolated from Redis publish failures so telemetry outages never block pipeline execution. |
| **NFR-08** | **Maintainability & CI Quality** | All backend changes shall pass automated pre-commit and GitHub Actions CI checks: `ruff`, `black`, `bandit` (`-ll`), and `pytest` unit/integration tests. |

---

## 4. Use Case Diagram & Specifications

### 4.1 System Use Case Diagram

```mermaid
flowchart LR
    Researcher(["Researcher"])
    OAuth(["OAuth Providers"])
    Academic(["Academic APIs"])
    LLM(["Gemini / Groq"])

    subgraph Scholaris ["Scholaris System"]
        UC1["UC-01: Auth & OAuth"]
        UC2["UC-02: Submit Query"]
        UC3["UC-03: Paper Approval"]
        UC4["UC-04: Live & Audit"]
        UC5["UC-05: Retry Pipeline"]
        UC6["UC-06: Export PDF/MD"]
        UC7["UC-07: Citation Graph"]
        UC8["UC-08: RAG Chat"]
    end

    Researcher --> UC1
    Researcher --> UC2
    Researcher --> UC3
    Researcher --> UC4
    Researcher --> UC5
    Researcher --> UC6
    Researcher --> UC7
    Researcher --> UC8

    UC1 --> OAuth
    UC2 --> Academic
    UC2 --> LLM
    UC3 --> Academic
    UC5 --> LLM
    UC8 --> LLM
```

### 4.2 Use Case Specifications

#### `UC-01`: User Authentication & OAuth Login
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher, Google / GitHub OAuth Provider |
| **Preconditions** | User is on `/login` or `/signup`. |
| **Main Flow** | 1. User enters email/password or clicks Google/GitHub sign-in.<br>2. For OAuth, browser redirects to provider and returns to `/auth/callback` with `code`.<br>3. Backend verifies credentials or exchanges OAuth code, creates/links `User` in PostgreSQL, and issues a JWT.<br>4. Frontend stores session in `AuthContext` and redirects to `/dashboard?tab=research`. |
| **Exceptions** | Invalid credentials return `401`; missing OAuth client ID displays configuration error; inactive accounts return `401`. |
| **Postconditions** | Authenticated JWT session is active. |

#### `UC-02`: Submit Research Query & Run Initial Screening
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher, Academic APIs, LLM Providers |
| **Preconditions** | User is authenticated; rate-limit quota (`5 req / 600s`) not exceeded. |
| **Main Flow** | 1. User submits topic query (`max_papers`, `citation_format`) on `/dashboard`.<br>2. Backend checks guardrails, creates `LiteratureReview`, and starts `_run_initial_graph`.<br>3. Agents 1–3 expand query, search ArXiv, PubMed, and Crossref, and screen abstracts.<br>4. Graph pauses at `human_interrupt` (`awaiting_user_input`) and emits WebSocket + `review_logs` events. |
| **Exceptions** | Guardrail violation returns `400`; rate limit returns `429`. |
| **Postconditions** | Screened candidate papers are saved and awaiting user approval. |

#### `UC-03`: Human-in-the-Loop Paper Approval / Find More
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher |
| **Preconditions** | Review is in `awaiting_user_input` state. |
| **Main Flow** | 1. User selects candidate papers in `PaperGrid` and clicks **Approve & Continue** (`decision="continue"`).<br>2. Backend calls `POST /api/v1/reviews/{id}/approve`, marks `is_approved=True`, and resumes `_resume_graph`.<br>3. Agents 5–9 run PDF extraction, `pgvector` embedding, gap analysis, citation verification, and synthesis. |
| **Alternate Flow** | User clicks **Find More** (`decision="find_more"`) $\rightarrow$ graph loops back to Agent 1 (`query_expansion`) to discover additional papers. |
| **Postconditions** | Review reaches `completed` with `synthesized_review` persisted. |

#### `UC-04`: Monitor Live Progress & Audit Timeline
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher |
| **Preconditions** | User opens `/reviews/{reviewId}`. |
| **Main Flow** | 1. `DownstreamProgress` connects to `ws://.../api/v1/ws/reviews/{id}`.<br>2. Redis Pub/Sub streams real-time stage updates as each agent node completes.<br>3. User/API can fetch persistent chronological logs via `GET /api/v1/reviews/{id}/audit`. |
| **Postconditions** | User sees live stage progression and milestone summaries. |

#### `UC-05`: Retry Failed Pipeline from Checkpoint
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher |
| **Preconditions** | Review has `status = "failed"` and a saved LangGraph checkpoint in Neon PostgreSQL. |
| **Main Flow** | 1. `ReviewDetail` renders `RetryBanner` with error/stage info.<br>2. User clicks **Retry**, calling `POST /api/v1/reviews/{id}/retry`.<br>3. Backend inspects `graph.aget_state(config)` (`snapshot.next`).<br>4. If `human_interrupt`, status resets to `awaiting_user_input`; otherwise `_resume_graph` continues from the exact pending node without re-running completed stages. |
| **Exceptions** | Non-failed review returns `400`; unauthorized user returns `403`. |
| **Postconditions** | Review resumes and completes from checkpoint. |

#### `UC-06`: View Synthesis Report & Export PDF / Markdown
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher |
| **Preconditions** | Review is `completed` with `synthesized_review`. |
| **Main Flow** | 1. `SynthesisReportViewer` displays Executive Summary, Thematic Clusters, Methodology Matrix, Research Gaps, and Verified References.<br>2. User clicks **Export PDF** $\rightarrow$ `GET /api/v1/reviews/{id}/export` compiles ReportLab PDF (or retrieves cached S3 PDF) and redirects (`302`) to a presigned S3 download URL.<br>3. User can also copy/export formatted Markdown via `formatReportAsMarkdown`. |
| **Exceptions** | Incomplete review export returns `400`. |
| **Postconditions** | Researcher obtains formatted report document. |

#### `UC-07`: Explore Knowledge Graph
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher |
| **Preconditions** | Review exists and user has access. |
| **Main Flow** | 1. User opens the **Knowledge Graph** tab (`/review/{id}?tab=graph`).<br>2. Frontend fetches `GET /api/v1/reviews/{id}/graph`.<br>3. `CitationKnowledgeGraph` renders an interactive D3.js force-directed network (`thematic_similarity` and `co_authorship` edges) with zoom/pan, draggable nodes, neutral isolated nodes, and on-click node detail inspection. |
| **Exceptions** | Oversized graphs exceeding guard limits return `413`. |
| **Postconditions** | Researcher inspects paper clusters and co-authorship connections visually. |

#### `UC-08`: Contextual RAG Chat with Review Papers
| Attribute | Details |
| :--- | :--- |
| **Actor(s)** | Researcher, LLM Providers |
| **Preconditions** | Review has indexed `paper_chunks` / synthesis data; chat rate limit (`20 req / 60s`) not exceeded. |
| **Main Flow** | 1. User asks a question in `ReviewChat`.<br>2. Backend embeds the question, performs `pgvector` cosine similarity search over `paper_chunks` for that `review_id`, and prompts Gemini/Groq to answer grounded in retrieved chunks.<br>3. `ChatMarkdown` renders the response with Markdown tables and KaTeX math (`$...$`, `$$...$$`) plus source citations. |
| **Exceptions** | Empty question returns `422`; rate limit exceeded returns `429`. |
| **Postconditions** | Grounded answer is displayed in the chat thread. |

---

## 5. User Stories & Acceptance Criteria

### Sprint 1 — Foundation, Infrastructure & Screening Core

| ID | User Story | Acceptance Criteria | Related FR / UC |
| :--- | :--- | :--- | :--- |
| **US-01** | As a **developer**, I want CI/CD pipelines, Docker containers, and PostgreSQL/`pgvector` + Redis connections configured so the team can build reliably. | - Ruff, Black, Bandit, and Pytest run on every PR.<br>- FastAPI connects to Neon PostgreSQL (`pgvector` enabled) and Redis with `/api/v1/health` returning `healthy`. | `NFR-01`, `NFR-08` |
| **US-02** | As a **researcher**, I want my query expanded into sub-queries and searched across ArXiv, PubMed, and Crossref so I get broad academic coverage. | - Agent 1 generates sub-queries.<br>- Agent 2 fetches and deduplicates papers across sources and caches complete results in Redis. | `FR-05`, `FR-06`, `UC-02` |
| **US-03** | As a **researcher**, I want irrelevant or paywalled papers filtered out automatically so I only review high-signal open-access candidates. | - Agent 3 grades abstracts using the Gemini $\rightarrow$ Groq LLM cascade (failing fast if both fail) and filters out papers without open-access full text. | `FR-07`, `UC-02` |

### Sprint 2 — 9-Agent Pipeline, Human-in-the-Loop & Core UI

| ID | User Story | Acceptance Criteria | Related FR / UC |
| :--- | :--- | :--- | :--- |
| **US-04** | As a **researcher**, I want to approve screened papers or request more papers before deep processing so I control the review scope. | - Pipeline pauses at `human_interrupt`.<br>- `POST /reviews/{id}/approve` supports both `continue` and `find_more` loop. | `FR-08`, `UC-03` |
| **US-05** | As a **researcher**, I want approved PDFs extracted, chunked into `pgvector`, and synthesized into a structured report with verified citations. | - S3 caches downloaded PDFs; `paper_chunks` stores 384D embeddings.<br>- Agents 7–9 produce `methodology_matrix`, `research_gaps`, `references`, `conclusion`, and `executive_summary`. | `FR-09`–`FR-12`, `UC-03` |
| **US-06** | As a **researcher**, I want real-time WebSocket progress updates instead of refreshing the page. | - Redis Pub/Sub streams live events to `/api/v1/ws/reviews/{id}`.<br>- `DownstreamProgress` updates stage cards in real time. | `FR-13`, `UC-04` |
| **US-07** | As a **researcher**, I want to ask follow-up questions about the reviewed papers and export my report. | - `ReviewChat` answers questions via `pgvector` RAG + renders Markdown/KaTeX.<br>- `GET /reviews/{id}/export` returns a compiled PDF via S3; UI supports Markdown export/copy. | `FR-12`, `FR-15`, `UC-06`, `UC-08` |

### Sprint 3 — Authentication, Security, Resiliency, Audit & Knowledge Graph

| ID | User Story | Acceptance Criteria | Related FR / UC |
| :--- | :--- | :--- | :--- |
| **US-08** | As a **researcher**, I want to register, log in, or use Google/GitHub OAuth so my reviews remain private to my account. | - `/auth/register`, `/auth/login`, `/auth/me`, `/auth/google`, `/auth/github` work end-to-end.<br>- Unowned review access returns HTTP `403`. | `FR-01`–`FR-03`, `UC-01` |
| **US-09** | As a **platform owner**, I want prompt guardrails and Redis sliding-window rate limiting so abusive inputs or traffic bursts do not exhaust LLM quotas. | - Prompt injection queries are blocked.<br>- Review creation is limited to `5/600s` and chat to `20/60s` with HTTP `429` + `Retry-After`. | `FR-04`, `NFR-03`, `NFR-05` |
| **US-10** | As a **researcher**, I want my pipeline state saved in Neon PostgreSQL so I can resume a failed review from where it stopped without losing work. | - `LazyPostgresSaver` persists snapshots in `checkpoints`, `checkpoint_blobs`, `checkpoint_writes`.<br>- `RetryBanner` + `POST /reviews/{id}/retry` resumes from the last pending node. | `FR-14`, `UC-05` |
| **US-11** | As a **researcher**, I want an audit timeline of every agent stage so I can inspect execution milestones and errors. | - `review_logs` records stage transitions.<br>- `GET /reviews/{id}/audit` returns chronological timeline entries. | `FR-13`, `NFR-07`, `UC-04` |
| **US-12** | As a **researcher**, I want an interactive citation knowledge graph to visualize relationships across reviewed papers. | - `GET /reviews/{id}/graph` returns topology capped at 70 nodes.<br>- `CitationKnowledgeGraph` renders interactive D3.js graph with zoom, drag, and node details. | `FR-15`, `NFR-06`, `UC-07` |
| **US-13** | As a **researcher**, I want the app to stay reliable during LLM quota limits, ArXiv blocks, and across mobile/desktop screens. | - Agents 1, 3, 7, 8, and 9 fall back from Gemini to Groq; `/chat` cascades Gemini models; ArXiv `403` falls back to OpenAlex.<br>- UI is responsive across mobile, tablet, and desktop viewports. | `FR-06`, `NFR-02`, `NFR-04` |

---

## 6. Requirements Traceability Matrix

| Requirement ID | Use Case(s) | User Story(ies) | Primary Implementation Module(s) |
| :--- | :--- | :--- | :--- |
| `FR-01`, `FR-02`, `FR-03` | `UC-01` | `US-08` | `backend/app/api/v1/auth.py`, `auth_service.py`, `oauth_service.py`, `AuthContext.tsx` |
| `FR-04` | `UC-02` | `US-09` | `backend/app/core/guardrails.py`, `rate_limit.py` |
| `FR-05`, `FR-06`, `FR-07` | `UC-02` | `US-02`, `US-03`, `US-13` | `query_expansion_node.py`, `discovery_node.py`, `screening_node.py`, `search_service.py` |
| `FR-08` | `UC-03` | `US-04` | `human_interrupt_node.py`, `reviews.py`, `paper-grid.tsx` |
| `FR-09`, `FR-10`, `FR-11` | `UC-03` | `US-05` | `pdf_extractor_node.py`, `vector_embedding_node.py`, `gap_analysis_node.py`, `citation_verifier_node.py` |
| `FR-12` | `UC-06` | `US-05`, `US-07` | `report_synthesis_node.py`, `export_service.py`, `SynthesisReportViewer.tsx` |
| `FR-13` | `UC-04` | `US-06`, `US-11` | `ws.py`, `redis_service.py`, `audit_service.py`, `DownstreamProgress.tsx` |
| `FR-14` | `UC-05` | `US-10` | `checkpointer.py`, `reviews.py`, `RetryBanner.tsx` |
| `FR-15` | `UC-07`, `UC-08` | `US-07`, `US-12` | `graph_service.py`, `chat_service.py`, `CitationKnowledgeGraph.tsx`, `ReviewChat.tsx` |
