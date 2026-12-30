<div align="center">

# 🔬 Multi-Agent Academic Research Assistant (Scholaris)

**Autonomous Human-in-the-Loop AI Pipeline for Deep Literature Reviews**

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-13.207.232.123%3A3000-2563EB?style=for-the-badge&logo=amazonaws&logoColor=white)](http://13.207.232.123:3000)
[![API Status](https://img.shields.io/badge/API_STATUS-HEALTHY-059669?style=for-the-badge&logo=fastapi&logoColor=white)](http://13.207.232.123:8000/api/v1/health)

![Python](https://img.shields.io/badge/PYTHON-3.11-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FASTAPI-0.110%2B-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LANGGRAPH-0.2%2B-FF6F00?style=for-the-badge&logo=langchain&logoColor=white)
![Gemini](https://img.shields.io/badge/GEMINI-3.1_FLASH_LITE-8E7CC3?style=for-the-badge&logo=google-gemini&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/POSTGRESQL-PGVECTOR-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/REDIS-5.0%2B-DC382D?style=for-the-badge&logo=redis&logoColor=white)
![React](https://img.shields.io/badge/REACT-19.1%2B-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/VITE-6.3%2B-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Docker Compose](https://img.shields.io/badge/DOCKER_COMPOSE-V2-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GITHUB_ACTIONS-CI%2FCD-2088FF?style=for-the-badge&logo=github-actions&logoColor=white)

</div>

---

An autonomous, human-in-the-loop multi-agent AI system designed to automate deep academic literature reviews using **LangGraph**, **FastAPI**, **PostgreSQL + `pgvector`**, **Redis**, **AWS S3**, and **React**.

## 📌 Table of Contents
1. [Project Overview](#1-project-overview)
2. [Service Links](#2-service-links)
3. [Tech Stack](#3-tech-stack)
4. [Quick Start](#4-quick-start)
5. [Port Mapping](#5-port-mapping)
6. [Environment Setup](#6-environment-setup)
7. [System Features](#7-system-features)
8. [Role Documentation & Submission Reports](#8-role-documentation--submission-reports)
9. [Architecture Diagrams](#9-architecture-diagrams)
10. [Repository Structure](#10-repository-structure)

---

## 1. Project Overview

**Scholaris** automates end-to-end academic literature reviews through a 9-agent LangGraph pipeline with persistent PostgreSQL checkpointing, real-time WebSocket progress streaming, human-in-the-loop paper approval, full-text PDF parsing with S3 caching, `pgvector` RAG chat, anti-hallucination citation verification, interactive D3.js citation knowledge graphs, and formatted PDF/Markdown report exports.

---

## 2. Service Links

| Service | Local | Live (AWS Elastic IP: 13.207.232.123) | Notes |
| :--- | :--- | :--- | :--- |
| **Web App Frontend** | [http://localhost:3000](http://localhost:3000) | [http://13.207.232.123:3000](http://13.207.232.123:3000) | React / Vite Single Page Application ||
| **Swagger Interactive Docs** | [http://localhost:8000/docs](http://localhost:8000/docs) | [http://13.207.232.123:8000/docs](http://13.207.232.123:8000/docs) | OpenAPI interactive documentation |
| **Health Check API** | [http://localhost:8000/api/v1/health](http://localhost:8000/api/v1/health) | [http://13.207.232.123:8000/api/v1/health](http://13.207.232.123:8000/api/v1/health) | Database and Redis connectivity check |
| **WebSocket Event Stream** | `ws://localhost:8000/api/v1/ws/reviews/{id}` | `ws://13.207.232.123:8000/api/v1/ws/reviews/{id}` | Real-time Redis Pub/Sub event broadcast |

---

## 3. Tech Stack

| Layer | Technology | Specification |
| :--- | :--- | :--- |
| **AI Orchestration** | LangGraph (`AsyncPostgresSaver`) | `>=0.2.0` — 9-agent stateful workflow with HITL interrupts & checkpointing |
| **LLM Engines** | Google Gemini + Groq Cloud | `gemini-3.1-flash-lite` primary with multi-model Gemini & Groq fallback cascade |
| **Relevance Classifier** | Scikit-Learn (TF-IDF) | `>=1.4.0` — deterministic relevance scoring fallback |
| **Backend Framework** | FastAPI / Uvicorn | `>=0.110.0` / `>=0.28.0` |
| **Database & Vector Store** | Neon PostgreSQL + `pgvector` | SQLAlchemy `>=2.0.0`, AsyncPG `>=0.29.0`, `384D` vector embeddings |
| **Cache, Pub/Sub & Rate Limit** | Upstash Redis | `>=5.0.0` — query caching, WebSocket event bus, Lua sliding-window rate limiting |
| **PDF Parsing & Export** | PyPDF / DefusedXML / ReportLab | Full-text section extraction & formatted PDF report generation |
| **Authentication** | JWT + OAuth 2.0 | `bcrypt` password hashing, Google & GitHub OAuth 2.0 |
| **Frontend UI & Visualization** | React / Vite / Tailwind / D3.js | React `^19.1.0`, Vite `^6.3.5`, KaTeX Markdown, interactive D3.js citation graph |
| **Cloud & DevOps** | AWS EC2, S3, Terraform, Docker, GitHub Actions | Elastic IP `13.207.232.123`, S3 PDF/report storage, automated CI/CD |
| **Quality Assurance** | Pytest, Vitest, Playwright, StrykerJS, Cosmic Ray, Locust, Bandit, OWASP ZAP | Unit, white-box, acceptance, GUI/WCAG 2.2 AA, mutation, load & security testing |

---

## 4. Quick Start (Independent Local Development)

This setup runs Scholaris locally using **your own** Neon PostgreSQL database (`pgvector`) and LLM API keys. Cloud hosting (AWS S3), OAuth, LangSmith, and Redis caching are optional and can be left unconfigured while working on the RAG pipeline and evaluation metrics.

### a) Environment Variables

1. Copy `.env.example` to `.env` in the repository root (do **not** reuse credentials from the original team repository):
   ```bash
   cp .env.example .env
   ```
   *(Optional)* Copy `frontend/.env.example` to `frontend/.env` if you want frontend-specific overrides. Otherwise, Vite automatically reads the root `.env`.
2. Fill in the required values:

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Your own Neon PostgreSQL connection string (`postgresql://...neon.tech/neondb?sslmode=require`) |
| `GEMINI_API_KEY` | **Yes** | Google Gemini API key (primary LLM for RAG chat & agent nodes) |
| `GEMINI_MODEL` / `GEMINI_FALLBACK_MODELS` | Optional | Defaults to `gemini-2.5-flash` with fallback cascade |
| `GROQ_API_KEY` | Optional | Groq Cloud fallback for pipeline nodes (note: `chat_service.py` currently uses Gemini only) |
| `HF_TOKEN` | Optional | Hugging Face read token to speed up `all-MiniLM-L6-v2` downloads |
| `JWT_SECRET_KEY` | Optional | Auto-generated and saved to `.jwt.key` if left as placeholder |
| `REDIS_URL`, `AWS_*`, `GOOGLE_*`, `GITHUB_*`, `LANGCHAIN_*` | Optional | Ignored/graceful fallback for local RAG development |

### b) Independent Neon Database + pgvector + Alembic Migrations

1. Create a new free project/database in [Neon](https://neon.tech) and copy its PostgreSQL connection string into `DATABASE_URL` in `.env`.
2. Run Alembic migrations from `backend/` (this automatically executes `CREATE EXTENSION IF NOT EXISTS vector;` and creates all tables including `paper_chunks` with `VECTOR(384)`):
   ```bash
   cd backend
   alembic upgrade head
   ```
   Common Alembic commands:
   ```bash
   alembic current                                     # Check applied revision
   alembic upgrade head --sql                          # Preview SQL offline without connecting
   alembic revision --autogenerate -m "describe change" # Create migration after editing ORM models
   alembic downgrade -1                                # Roll back one migration
   ```

### c) Manual Setup (Without Docker)

#### Prerequisites
| Component | Requirement | Setup Notes |
| :--- | :--- | :--- |
| **Python** | Version `3.11+` | Primary runtime for FastAPI, Alembic, and agent nodes |
| **Node.js** | Version `20+` | Node runtime for React / Vite frontend |
| **Database** | Neon PostgreSQL | New independent database with `pgvector` enabled via Alembic |
| **Cache** | Redis (Optional) | Only needed for caching, rate limiting, and WebSocket Pub/Sub |

#### Environment Activation & Server Execution

**Linux / macOS / WSL**:
```bash
# 1. Backend setup & startup
cd backend
python3 -m venv .venv-linux
source .venv-linux/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

> **WSL Tip:** If you also use Windows, keep separate virtual environments (e.g. `.venv-linux` on WSL or a path outside `/mnt/d`). Similarly, `frontend/node_modules` installed on Windows lacks Linux binaries (`@rollup/rollup-linux-x64-gnu`) — run `npm ci` inside WSL before starting Vite on Linux.

**Windows (PowerShell)**:
```powershell
# 1. Backend setup & startup
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

**Frontend (React / Vite)**:
```bash
# 2. Start React Frontend (note: Vite runs on port 5173 by default unless configured)
cd frontend
npm ci
npm run dev
```

**Verification Commands**:
```bash
# Backend linting, security & tests (from repo root)
ruff check backend/app backend/alembic
black --check backend/alembic
bandit -r backend/app -s B101
pytest -q

# Frontend typecheck, build & unit tests
cd frontend && npm run build && npm test
```

### d) Docker Setup (Optional)

```bash
# Build and start container stack in background
docker compose up --build -d

# View container logs in real time
docker compose logs -f

# Stop and remove containers
docker compose down
```

---

## 5. Port Mapping

| Service | Port | Manual Access URL | Docker Container Port |
| :--- | :--- | :--- | :--- |
| **Frontend Web App** | `3000` | [http://localhost:3000](http://localhost:3000) | `3000:3000` |
| **FastAPI Backend** | `8000` | [http://localhost:8000](http://localhost:8000) | `8000:8000` |
| **PostgreSQL Database** | `5432` | Remote Neon DB (`DATABASE_URL`) | External Pooler |
| **Redis Cache** | `6379` | Upstash Redis (`REDIS_URL`) | External TLS Endpoint |

---

## 6. Environment Setup

Reference [.env.example](.env.example) to configure environment variables:

```bash
# Application Settings
PROJECT_NAME="Multi-Agent Academic Research Assistant"
API_V1_STR="/api/v1"
ENVIRONMENT="development"

# Neon PostgreSQL & Upstash Redis
DATABASE_URL="postgresql://neondb_owner:pass@ep-cool-db.aws.neon.tech/neondb?sslmode=require"
REDIS_URL="rediss://default:pass@cool-redis.upstash.io:6379"

# LLM API Keys (Google Gemini primary + Groq fallback)
GEMINI_API_KEY="AIzaSy..."
GROQ_API_KEY="gsk_..."

# Optional S3-Compatible PDF & Export Storage
AWS_REGION="ap-south-1"
AWS_S3_BUCKET="your-s3-bucket-name"

# JWT & CORS
JWT_SECRET_KEY="your-jwt-secret"
CORS_ORIGINS="http://localhost:3000,http://localhost:5173"

# Frontend Environment Variables (Vite)
VITE_API_URL="http://localhost:8000/api/v1"
```

---

## 7. System Features

| Feature | Short Description | Document Link |
| :--- | :--- | :--- |
| **Query Expansion & Classification** | Deconstructs queries into sub-topics and routes to target academic domains (Agent 1). | [AI Architecture](docs/ai.md) |
| **Multi-Source Discovery** | Fetches papers from ArXiv, PubMed, OpenAlex, Crossref, and bioRxiv/medRxiv with deduplication and OpenAlex fallback (Agent 2). | [AI Architecture](docs/ai.md) |
| **Relevance Screening** | Grades paper abstracts with Gemini/Groq LLM scoring and TF-IDF fallback (Agent 3). | [AI Architecture](docs/ai.md) |
| **Human-in-the-Loop Interrupt** | Interactive paper approval grid with checkpoint pause/resume and query refinement (Agent 4). | [Frontend Docs](docs/frontend.md) |
| **Full-Text PDF Extraction & S3 Cache** | Downloads open-access PDFs to AWS S3 and extracts structured sections (*Methods, Results, Limitations*) (Agent 5). | [Backend Docs](docs/backend.md) |
| **`pgvector` RAG Storage & Chat** | Chunks papers into `384D` vector embeddings for semantic retrieval and multi-turn grounded RAG chat with Markdown/KaTeX rendering (Agent 6). | [Backend Docs](docs/backend.md) |
| **Methodology & Gap Analysis** | Extracts comparative experimental matrices and identifies unresolved research opportunities (Agent 7). | [AI Architecture](docs/ai.md) |
| **Citation Verification** | Cross-checks references against real DOIs/PMIDs to eliminate LLM hallucinations (Agent 8). | [AI Architecture](docs/ai.md) |
| **Structured Synthesis & PDF Export** | Generates structured JSON reports, ReportLab S3-cached PDF exports, and Markdown downloads (Agent 9). | [AI Architecture](docs/ai.md) |
| **Interactive Citation Knowledge Graph** | D3.js force-directed graph visualizing `thematic_similarity` and `co_authorship` links with cluster highlighting. | [Frontend Docs](docs/frontend.md) |
| **Checkpointing, Retry & Audit Trail** | `LazyPostgresSaver` state persistence, one-click mid-pipeline retry (`POST /reviews/{id}/retry`), and bounded agent audit timeline (`GET /reviews/{id}/audit`). | [Backend Docs](docs/backend.md) |
| **Auth, OAuth & Security Guardrails** | Email/password JWT + Google/GitHub OAuth 2.0, prompt-injection/XSS & SSRF guardrails, Redis sliding-window rate limiting, and user-scoped IDOR protection. | [Backend Docs](docs/backend.md) |

---

## 8. Role Documentation & Submission Reports

| Document / Area | Link | Scope |
| :--- | :--- | :--- |
| **Frontend Engineer Docs** | [Frontend Docs](docs/frontend.md) | React/Vite UI, Research Input, Approval Grid, RAG Chat, D3 Graph, Report Export |
| **Backend Engineer Docs** | [Backend Docs](docs/backend.md) | FastAPI routes, PostgreSQL models, Redis caching/rate-limiting, PDF & vector services |
| **AI / LangGraph Engineer Docs** | [AI Docs](docs/ai.md) | `AgentState` schema, 9-agent nodes, Gemini/Groq structured output, graph orchestrator |
| **DevOps / Cloud Engineer Docs** | [DevOps Docs](docs/devops.md) | AWS EC2, Elastic IP, Terraform, S3 storage, Docker Compose, GitHub Actions CI/CD |
| **Submission & Testing Reports** | [Testing Reports](docs/Submission%20Docs/testing-reports/) | Unit, white-box, system/acceptance, GUI/WCAG, mutation, load & security reports |

---

## 9. Architecture Diagrams

| Type | Link | What it covers |
| :--- | :--- | :--- |
| **Activity Diagram** | [Activity Diagram](docs/diagrams/activity.md) | Complete 9-agent execution flow, human interrupt, and domain routing |
| **Class Diagram** | [Class Diagram](docs/diagrams/class.md) | Database ORM models (`LiteratureReview`, `Paper`, `PaperChunk`, `User`) and Pydantic schemas |
| **Sequence Diagram** | [Sequence Diagram](docs/diagrams/sequence.md) | End-to-end API interaction, WebSocket checkpoint streaming, and database persistence |
| **State Diagram** | [State Diagram](docs/diagrams/state.md) | State machine transitions of `AgentState` from `pending` to `synthesis_completed` |

---

## 10. Repository Structure

```text
.
├── .github/
│   └── workflows/          # GitHub Actions CI & CD pipelines (ci.yml, deploy.yml)
├── backend/
│   ├── app/
│   │   ├── agents/         # LangGraph AgentState, orchestrator, checkpointer, and 9 agent nodes
│   │   ├── api/            # FastAPI v1 route endpoints (auth, health, papers, reviews, ws)
│   │   ├── core/           # Configuration, security/JWT, rate limiter, guardrails
│   │   ├── db/             # SQLAlchemy async engine, session, and base definitions
│   │   ├── models/         # ORM models (LiteratureReview, Paper, PaperChunk, User, Log)
│   │   ├── schemas/        # Pydantic data validation schemas
│   │   └── services/       # Search, PDF parser, Redis, S3 export, audit, graph, vector & chat services
│   ├── tests/              # Pytest unit and integration test suites
│   ├── Dockerfile          # Backend container definition (python:3.11-slim)
│   └── requirements.txt    # Python dependencies manifest
├── docs/
│   ├── assets/             # Architecture images and diagrams
│   ├── diagrams/           # Activity, Class, Sequence, and State diagram guides
│   ├── Submission Docs/    # Final submission docs (00-11), Presentation, UI design & testing-reports
│   ├── ai.md               # AI Multi-Agent system specification
│   ├── backend.md          # Backend API & database documentation
│   ├── devops.md           # AWS cloud infrastructure & Terraform guides
│   └── frontend.md         # React frontend UI documentation
├── frontend/
│   ├── e2e/                # Playwright E2E, GUI responsive & axe-core accessibility specs
│   ├── src/                # React application components, pages, hooks, and context
│   ├── tests/              # Vitest frontend unit and component test suites
│   ├── Dockerfile          # Frontend multi-stage Nginx container definition
│   └── package.json        # Frontend Node.js dependencies
├── terraform/              # AWS EC2, Elastic IP, S3, and Security Group IaC scripts
├── .env.example            # Environment variables template
├── cosmic-ray.toml         # Backend mutation testing configuration
├── docker-compose.yml      # Multi-container service definition
└── pyproject.toml          # Ruff, Black, Bandit, and Pytest configuration
```
