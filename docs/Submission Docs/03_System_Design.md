# 03. System Design (Combined Architecture)

## Table of Contents
1. [High-Level System Architecture](#1-high-level-system-architecture)
2. [Subsystem & Layer Breakdown](#2-subsystem--layer-breakdown)
3. [API & WebSocket Specification](#3-api--websocket-specification)
4. [Database & Storage Architecture](#4-database--storage-architecture)
5. [Caching, Rate Limiting, Checkpointing & Fallback Design](#5-caching-rate-limiting-checkpointing--fallback-design)
6. [Cloud & Container Deployment Architecture](#6-cloud--container-deployment-architecture)

---

## 1. High-Level System Architecture

Scholaris uses an asynchronous, event-driven multi-tier architecture combining a **React / Vite** SPA, **Nginx** reverse proxy, **FastAPI** backend, **LangGraph** 9-agent orchestrator, **Neon PostgreSQL (`pgvector`)**, **Upstash Redis**, and **AWS S3**.

```mermaid
flowchart TD
    Client["Browser Client"] --> Nginx["Nginx Reverse Proxy :3000"]
    Nginx -->|"Static SPA"| ReactUI["React / Vite UI"]
    Nginx -->|"/api/ REST & WS"| FastAPI["FastAPI Backend :8000"]

    FastAPI --> Guard["Guardrails & Auth"]
    FastAPI --> RL["Redis RateLimiter"]
    FastAPI --> Graph["LangGraph 9-Agent Pipeline"]

    Graph --> Checkpointer["Neon Checkpointer"]
    Graph --> NeonDB["Neon PostgreSQL + pgvector"]
    Graph --> Redis["Upstash Redis Cache / PubSub"]
    Graph --> S3["AWS S3 PDF Bucket"]
    Graph --> LLM["Gemini / Groq LLMs"]
    Graph --> Academic["ArXiv / OpenAlex / PubMed / Crossref"]
```

---

## 2. Subsystem & Layer Breakdown

| Layer | Technology | Core Responsibilities |
| :--- | :--- | :--- |
| **Presentation Layer** | React 19, Vite 6, TypeScript, Tailwind CSS 4, D3.js | Research prompt entry, `PaperGrid` approval UI, real-time `DownstreamProgress` stepper, `RetryBanner`, `SynthesisReportViewer` (Markdown copy/export), `CitationKnowledgeGraph` (`/review/{id}?tab=graph`), `ReviewChat` (`ChatMarkdown` + KaTeX). |
| **Proxy & Routing Layer** | Nginx (`nginx:alpine`) | Serves compiled Vite static assets on port `3000`, handles SPA `try_files` routing, and proxies `/api/` REST and WebSocket upgrade traffic to `backend:8000`. |
| **API & Security Layer** | FastAPI, Uvicorn, `bcrypt`, PyJWT | Exposes `/api/v1/auth/*`, `/api/v1/reviews/*`, `/api/v1/health`, and `/api/v1/ws/reviews/{id}`; enforces JWT verification, multi-tenant `_check_review_access`, prompt guardrails, and Redis rate limiting. |
| **AI Orchestration Layer** | LangGraph, Google GenAI, Groq SDK, `sentence-transformers` | Executes the 9-node `StateGraph` (`query_expansion` $\rightarrow$ `report_synthesis`), human-in-the-loop pause/loop, multi-source PDF extraction, local 384D `all-MiniLM-L6-v2` embeddings, and RAG Q&A. |
| **Data, Cache & Storage Layer** | Neon PostgreSQL (`pgvector`), Upstash Redis, AWS S3 | Stores ORM entities, 384D `paper_chunks` vectors, `review_logs` audit trail, LangGraph `checkpoints` (`JSONB`), 1-hour search cache, Pub/Sub event streams, sliding-window sorted sets, and cached PDFs. |

---

## 3. API & WebSocket Specification

### 3.1 Authentication Endpoints (`/api/v1/auth`)

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Public | Register user with `bcrypt` password hash; returns JWT + user profile. |
| `POST` | `/api/v1/auth/login` | Public | Authenticate email/password; returns JWT bearer token. |
| `GET` | `/api/v1/auth/me` | Bearer JWT | Return current authenticated user profile. |
| `POST` | `/api/v1/auth/google` | Public | Verify Google ID token or exchange OAuth code; link/create user and return JWT. |
| `POST` | `/api/v1/auth/github` | Public | Exchange GitHub OAuth code; link/create user and return JWT. |

### 3.2 Literature Review & System Endpoints

| Method | Path | Auth / Access | Rate Limit | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | None | Checks PostgreSQL and Redis connectivity. |
| `POST` | `/api/v1/reviews/` | Optional JWT | `5 / 600s` | Validates query guardrails, creates `LiteratureReview`, starts Agents 1–3. |
| `GET` | `/api/v1/reviews/` | Optional JWT | None | Lists reviews scoped to the authenticated user (or public/anonymous). |
| `GET` | `/api/v1/reviews/{id}` | `_check_review_access` | None | Returns review status, papers, and `synthesized_review`. |
| `POST` | `/api/v1/reviews/{id}/approve` | `_check_review_access` | None | Submits `continue` or `find_more` decision to resume LangGraph. |
| `POST` | `/api/v1/reviews/{id}/retry` | `_check_review_access` | None | Resumes a `failed` review from its latest Neon LangGraph checkpoint. |
| `GET` | `/api/v1/reviews/{id}/audit` | `_check_review_access` | None | Returns chronological `review_logs` milestones (backend-only endpoint). |
| `GET` | `/api/v1/reviews/{id}/graph` | `_check_review_access` | None | Builds knowledge graph topology (`thematic_similarity` & `co_authorship` edges, max 70 nodes). |
| `POST` | `/api/v1/reviews/{id}/chat` | `_check_review_access` | `20 / 60s` | Answers questions grounded in `paper_chunks` via `pgvector` RAG. |
| `GET` | `/api/v1/reviews/{id}/export` | `_check_review_access` | None | Compiles ReportLab PDF (cached in S3) and returns `302` presigned download redirect. |
| `WS` | `/api/v1/ws/reviews/{id}` | Unauthenticated | None | Subscribes to Redis channel `review:{id}:events` and streams live stage JSON frames. |

---

## 4. Database & Storage Architecture

### 4.1 Combined Entity-Relationship Diagram (Neon PostgreSQL)

The database contains **5 active SQLAlchemy ORM tables** (`users`, `literature_reviews`, `papers`, `paper_chunks`, `review_logs`) and **4 LangGraph checkpointer tables** (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`, `checkpoint_migrations`).

```mermaid
erDiagram
    USERS ||--o{ LITERATURE_REVIEWS : owns
    LITERATURE_REVIEWS ||--o{ PAPERS : contains
    LITERATURE_REVIEWS ||--o{ REVIEW_LOGS : logs
    PAPERS ||--o{ PAPER_CHUNKS : chunks
    CHECKPOINTS ||--o{ CHECKPOINT_BLOBS : blobs
    CHECKPOINTS ||--o{ CHECKPOINT_WRITES : writes

    USERS {
        int id PK
        string email UK
        string hashed_password
        bool is_active
        datetime created_at
    }

    LITERATURE_REVIEWS {
        int id PK
        int user_id FK
        string user_query
        string status
        json synthesized_review
        datetime created_at
    }

    PAPERS {
        int id PK
        int review_id FK
        string title
        json authors
        text abstract
        string arxiv_id
        string doi
        string pubmed_id
        text pdf_url
        json sections
        float relevance_score
        bool is_approved
    }

    PAPER_CHUNKS {
        int id PK
        int paper_id FK
        int chunk_index
        string section_name
        text content
        vector_384 embedding
    }

    REVIEW_LOGS {
        int id PK
        int review_id FK
        string agent_name
        text message
        string status
        json payload
        datetime created_at
    }

    CHECKPOINTS {
        text thread_id PK
        text checkpoint_ns PK
        text checkpoint_id PK
        text parent_checkpoint_id
        jsonb checkpoint
        jsonb metadata
    }

    CHECKPOINT_BLOBS {
        text thread_id PK
        text checkpoint_ns PK
        text channel PK
        text version PK
        bytea blob
    }

    CHECKPOINT_WRITES {
        text thread_id PK
        text checkpoint_ns PK
        text checkpoint_id PK
        text task_id PK
        int idx PK
        bytea blob
    }
```

### 4.2 AWS S3 Object Key Layout

| Purpose | S3 Key Pattern | Behavior |
| :--- | :--- | :--- |
| **ArXiv PDF Cache** | `papers/arxiv/{arxiv_id}.pdf` | Checked before network download; uploaded after valid PDF extraction. |
| **PubMed PDF Cache** | `papers/pubmed/{pubmed_id}.pdf` | Checked/written for PubMed Central resolved PDFs. |
| **DOI PDF Cache** | `papers/dois/{normalized_doi}.pdf` | Checked/written for Unpaywall/OpenAlex DOI-resolved PDFs. |
| **Title Hash PDF Cache** | `papers/titles/{sha256_title}.pdf` | Fallback cache key when no ArXiv/PMID/DOI identifier is available. |
| **Exported Review PDFs** | `exports/literature_review_{review_id}.pdf` | Compiled ReportLab PDF cached in S3 and served via presigned `302` redirect. |

---

## 5. Caching, Rate Limiting, Checkpointing & Fallback Design

| Mechanism | Implementation Details |
| :--- | :--- |
| **Redis Search Cache** | Keys formatted as `academic_search:v2:{query}:{max_results}:{sorted_sources}` with `CACHE_EXPIRY = 3600s`. Only writes when `not failed_sources and papers` so partial API failures are never cached. |
| **Redis Pub/Sub Streaming** | Agent milestones publish JSON events to `review:{review_id}:events`. `_safe_publish_review_event` isolates Redis outages from pipeline execution and DB audit writes. |
| **Redis Lua Rate Limiter** | Atomic Lua script on sorted sets (`ZREMRANGEBYSCORE`, `ZCARD`, `ZADD`, `EXPIRE`). Identifies users via JWT `user_id` or rightmost untrusted `X-Forwarded-For` IP; fails open if Redis is down. |
| **Persistent Neon Checkpointer** | `LazyPostgresSaver` wraps `AsyncPostgresSaver` with lazy pool creation, `10s` open / `15s` setup timeouts, thread-to-backend pinning, and `MemorySaver` fallback if Postgres is unavailable at initial write. |
| **LLM Fallback Cascades** | Agents `1`, `3`, `7`, `8`, and `9` cascade Google Gemini (`gemini-3.1-flash-lite` $\rightarrow$ `gemini-2.5-flash`) $\rightarrow$ Groq Cloud (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`). `/chat` cascades Gemini models only. |
| **ArXiv `403` OpenAlex Fallback** | `_request_with_retries` fails fast on `403 Forbidden`; `_search_arxiv` falls back to OpenAlex (`primary_location.source.id:S4306400194`) and reconstructs abstracts from `abstract_inverted_index`. |
| **Security Guardrails** | `enforce_query_guardrail` blocks prompt injections; `pdf_service.py` enforces SSRF protection and magic-byte PDF validation; `defusedxml` parses XML safely. |

---

## 6. Cloud & Container Deployment Architecture

* **Containerization:** `docker-compose.yml` runs `frontend` (`node:20-alpine` build $\rightarrow$ `nginx:alpine` on port `3000`) and `backend` (`python:3.11-slim` + Uvicorn on port `8000`).
* **AWS Infrastructure (Terraform):** Provisions `t3.micro` Ubuntu 24.04 EC2 instance (`ap-south-1`), Elastic IP, Security Group (`22`, `80`, `443`, `3000`, `8000`), RSA key pair, and S3 PDF bucket.
* **CI/CD (GitHub Actions):**
  * `ci.yml` runs `ruff`, `black`, `bandit -ll`, and `pytest` against a `pgvector:pg16` service container on every PR/push to `main`.
  * `deploy.yml` ensures 4GB swap space on EC2, prunes stale Docker layers, copies root `.env` to `frontend/.env`, builds `frontend` and `backend` sequentially, and restarts the stack.
