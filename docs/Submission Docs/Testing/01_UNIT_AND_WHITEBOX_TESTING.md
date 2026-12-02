# 01 — Unit Testing, White-Box Testing & Code Coverage

This document details **how Unit & White-Box Testing was implemented** across both Backend (Python / `pytest`) and Frontend (React + TypeScript / `Vitest`), along with complete statement and branch coverage tables distilled from [backend/baseline_coverage.txt](../../testing-reports/backend/baseline_coverage.txt) and [frontend/final_coverage.txt](../../testing-reports/frontend/final_coverage.txt).

---

## 1. How Unit & White-Box Testing Was Done

### White-Box Testing Strategy
1. **Branch Coverage Enforcement:**
   - **Backend:** Configured `[tool.coverage.run]` (`branch = true`, `source = ["backend/app"]`) and `[tool.coverage.report]` (`exclude_lines` for `pragma: no cover`, `if __name__ == "__main__":`, `TYPE_CHECKING`, `NotImplementedError`) in [pyproject.toml](../../../pyproject.toml).
   - **Frontend:** Configured `@vitest/coverage-v8` (`provider: "v8"`, `reporter: ["text", "html"]`) in [frontend/vitest.config.ts](../../../frontend/vitest.config.ts), targeting `src/**/*.{ts,tsx}` and excluding non-logic files (`src/main.tsx`, `src/types/**`, `src/data/**`, `**/index.ts`).
2. **Isolation & Dependency Mocking:**
   - **LLM APIs:** `genai.Client` is patched (`unittest.mock.patch`) to return deterministic fixtures; [conftest.py](../../../backend/tests/conftest.py) clears `GROQ_API_KEY` automatically (`isolate_groq_api_key_for_unit_tests`).
   - **Auth & Rate Limiters:** FastAPI `app.dependency_overrides` injects mock users (`get_current_user` / `get_current_user_optional`) and bypasses Redis rate limiters in non-rate-limit endpoint tests (`mock_rate_limiters` in `conftest.py`).
   - **Frontend HTTP / WebSockets:** `vi.stubGlobal("fetch", ...)` and mock WebSocket classes test `200`, `401`, `409`, `422`, `429`, `500`, malformed JSON, and transport-failure branches deterministically.
3. **Parametrized Branch Sweeps:** `@pytest.mark.parametrize` (Backend) and `it.each(...)` (Frontend) exercise multiple conditional branches cleanly in a single test function.

---

## 2. Backend Unit & White-Box Testing (`pytest` + `pytest-cov`)

- **Tools:** `pytest 9.2.0`, `pytest-asyncio`, `pytest-cov 7.1.0`, `httpx`
- **Command:**
  ```powershell
  .venv\Scripts\python.exe -m pytest backend/tests --cov=app --cov-branch --cov-report=term-missing --cov-report=html
  ```
- **Baseline Run Summary (`TEST-04`):** **379 collected across 35 test files** (**375 passed, 4 skipped** when local PostgreSQL/Redis are not running; CI runs all tests with `pgvector/pg16` and `redis:7-alpine`).
  *(Note: After `baseline_coverage.txt` was recorded, PR #157 also added `+689` lines to `backend/tests/unit/test_audit.py`.)*

### 2.1 Backend Test Files Inventory (35 Files)

| Area | Test File(s) | Coverage Focus |
| :--- | :--- | :--- |
| **Orchestrator, Graph & Retry** | `test_agents.py`, `test_pipeline_execution.py`, `unit/test_graph.py`, `unit/test_checkpointer.py`, `test_tracing.py`, `unit/test_retry_api.py` | LangGraph routing, Postgres checkpointer sanitization/fallbacks, tracing, mid-pipeline retry. |
| **AI Agent Nodes (Agents 01–09)** | `test_query_expansion.py`, `test_discovery.py`, `test_screening.py`, `test_human_interrupt.py`, `test_pdf_extractor.py`, `test_vector_embedding.py`, `test_gap_analysis.py`, `test_citation_verifier.py`, `test_report_synthesis.py`, `test_groq_service.py` | Prompt building, deterministic LLM parsing, Groq fallback cascade, HITL pause/resume, PDF extraction, citation verification, gap analysis, report synthesis. |
| **RAG, Vectors & Streaming** | `test_vector.py`, `test_chat.py`, `test_streaming_and_chat.py`, `test_redis.py`, `test_ws.py` | Chunking & embeddings, Redis Pub/Sub event serialization/publishing, WebSocket lifecycle, RAG chat grounding. |
| **Auth, OAuth & Access Control** | `unit/test_auth.py`, `unit/test_oauth.py`, `test_reviews_user.py`, `unit/test_rate_limit.py` | JWT signing/expiry/tampering, Google & GitHub OAuth exchanges, sliding-window rate limits, multi-tenant IDOR (`403`). |
| **Guardrails, PDF & Models** | `test_guardrails.py`, `test_health.py`, `test_pdf.py`, `test_export.py`, `test_search.py`, `test_db.py`, `test_review_models.py`, `unit/test_audit.py`, `unit/test_pubmed_approval.py`, `test_placeholder.py` | Prompt-injection/XSS rejection, 10 SSRF URL blocks, ReportLab/S3 export, ORM models, schemas, audit logging. |

### 2.2 Backend Module-by-Module Coverage (`72%` Baseline — `4,464` Stmts, `1,650` Branches)

| Module (`backend/app/...`) | Stmts | Miss | Branch | BrPart | Cover | Status |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `agents/orchestrator.py` | 42 | 0 | 2 | 0 | **100%** | Complete |
| `agents/state.py` | 21 | 0 | 0 | 0 | **100%** | Complete |
| `db/base.py` | 3 | 0 | 0 | 0 | **100%** | Complete |
| `schemas/agent_outputs.py`, `audit.py`, `chat.py`, `graph.py`, `oauth.py`, `paper.py` | 136 | 0 | 0 | 0 | **100%** | Complete |
| `api/v1/auth.py` | 58 | 1 | 12 | 1 | **97%** | High |
| `models/review.py` | 32 | 1 | 0 | 0 | **97%** | High |
| `services/redis_service.py` | 57 | 1 | 10 | 2 | **96%** | High |
| `models/paper.py` | 24 | 1 | 0 | 0 | **96%** | High |
| `core/security.py` | 42 | 1 | 14 | 2 | **95%** | High |
| `schemas/auth.py` | 38 | 1 | 4 | 1 | **95%** | High |
| `models/user.py` | 19 | 1 | 0 | 0 | **95%** | High |
| `models/chunk.py` | 18 | 1 | 0 | 0 | **94%** | High |
| `agents/nodes/human_interrupt_node.py` | 36 | 1 | 20 | 3 | **93%** | High |
| `agents/nodes/screening_node.py` | 117 | 9 | 44 | 4 | **92%** | High |
| `models/log.py` | 25 | 2 | 0 | 0 | **92%** | High |
| `core/guardrails.py` | 87 | 6 | 36 | 5 | **91%** | High |
| `api/v1/health.py` | 30 | 2 | 4 | 1 | **91%** | High |
| `agents/nodes/query_expansion_node.py` | 77 | 8 | 20 | 1 | **91%** | High |
| `api/deps.py` | 30 | 3 | 8 | 1 | **89%** | High |
| `services/auth_service.py` | 56 | 3 | 18 | 6 | **88%** | High |
| `core/config.py` / `main.py` | 95 | 10 | 6 | 3 | **87%** | High |
| `core/rate_limit.py` | 54 | 5 | 10 | 2 | **86%** | High |
| `agents/nodes/discovery_node.py` | 92 | 8 | 42 | 9 | **86%** | High |
| `agents/nodes/pdf_extractor_node.py` | 72 | 8 | 34 | 8 | **85%** | High |
| `agents/checkpointer.py` | 154 | 23 | 42 | 5 | **84%** | Good |
| `services/export_service.py` | 201 | 32 | 38 | 4 | **82%** | Good |
| `services/graph_service.py` | 131 | 15 | 78 | 18 | **82%** | Good |
| `services/oauth_service.py` | 163 | 22 | 84 | 25 | **80%** | Good |
| `agents/nodes/citation_verifier_node.py` | 138 | 25 | 64 | 20 | **78%** | Moderate |
| `agents/nodes/report_synthesis_node.py` | 473 | 86 | 248 | 49 | **78%** | Moderate |
| `services/groq_service.py` | 65 | 16 | 14 | 1 | **78%** | Moderate |
| `agents/nodes/gap_analysis_node.py` | 105 | 23 | 40 | 11 | **74%** | Moderate |
| `agents/tracing.py` | 24 | 5 | 6 | 1 | **73%** | Moderate |
| `api/v1/ws.py` | 128 | 32 | 50 | 12 | **71%** | Target for `TEST-05` |
| `services/pdf_service.py` | 365 | 119 | 154 | 23 | **65%** | Target for `TEST-05` |
| `agents/nodes/vector_embedding_node.py` | 244 | 73 | 170 | 28 | **64%** | Target for `TEST-05` |
| `services/vector_service.py` | 160 | 54 | 66 | 17 | **62%** | Target for `TEST-05` |
| `db/session.py` | 28 | 11 | 8 | 2 | **53%** | Target for `TEST-05` |
| `api/v1/reviews.py` | 519 | 225 | 198 | 37 | **52%** | Target for `TEST-05` |
| `services/audit_service.py` | 39 | 24 | 0 | 0 | **38%** | Updated in PR #157 |
| `services/search_service.py` | 197 | 148 | 78 | 4 | **21%** | Target for `TEST-05` |
| `services/chat_service.py` | 58 | 50 | 28 | 0 | **9%** | Target for `TEST-05` |
| `agents/nodes/synthesis_node.py`, `api/v1/papers.py`, `schemas/review.py` | 11 | 11 | 0 | 0 | **0%** | Legacy/minimal stubs |
| **TOTAL (Baseline `TEST-04`)** | **4464** | **1067** | **1650** | **306** | **72%** | **Pending `TEST-05` expansion** |

> **Pending (`TEST-05` / `#162`):** Close remaining branches in `chat_service.py`, `search_service.py`, `vector_service.py`, `pdf_service.py`, `ws.py`, and `reviews.py` (`/graph` & `/retry` IDOR, SQLi payloads, exact `min-1`/`max+1` boundaries), then save `docs/testing-reports/backend/final_coverage.txt` and update this table.

---

## 3. Frontend Unit & White-Box Testing (`Vitest` + React Testing Library)

- **Tools:** `Vitest v5.1.2`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@vitest/coverage-v8`
- **Command:** `cd frontend && npm run test:coverage`
- **Latest Result ([frontend/final_coverage.txt](../../testing-reports/frontend/final_coverage.txt)):** **15 / 15 test files passed (122 / 122 tests passed)** in `17.54s`.

### 3.1 Coverage Progression

| Milestone | Test Files | Tests Passed | Stmts | Branches | Funcs | Lines |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Baseline (`TEST-07`)** | 8 | 88 | 28.94% | 24.64% | 28.02% | 29.63% |
| **Expanded (`TEST-08`)** | 14 | 117 | 62.00% | 50.86% | 63.10% | 63.93% |
| **Latest (`TEST-09`)** | **15** | **122** | **65.19%** | **54.44%** | **66.86%** | **67.32%** |

### 3.2 All 15 Frontend Test Files Explained

| Test File | Tests | Verified Behavior |
| :--- | :---: | :--- |
| [AuthContext.test.tsx](../../../frontend/tests/AuthContext.test.tsx) | 5 | Login, register, `setSession`, logout token persistence/cleanup, expired-session handling. |
| [ProtectedRoute.test.tsx](../../../frontend/tests/ProtectedRoute.test.tsx) | 6 | Unauthenticated redirect to `/login`, login/signup validation, password toggle, OAuth `AuthCallback` exchange/errors. |
| [api.test.ts](../../../frontend/tests/api.test.ts) | 8 | Base URL resolution, JWT auth headers, health, review creation (`200`/`422`/`500`), graph, RAG chat, OAuth APIs, token cleanup. |
| [retry-api.test.ts](../../../frontend/tests/retry-api.test.ts) | 12 | `retryReviewPipeline` encoded IDs, Bearer headers, FastAPI `detail` error parsing (`409`/`400`/`503`/`502`), transport failure propagation. |
| [useReviewWebSocket.test.tsx](../../../frontend/tests/useReviewWebSocket.test.tsx) | 4 | WebSocket connection lifecycle, stage/progress event parsing, reconnect & close cleanup. |
| [useDownstreamWebSocket.test.tsx](../../../frontend/tests/useDownstreamWebSocket.test.tsx) | 13 | Downstream Agents 05–09 WebSocket event updates, completion, and error transitions. |
| [HomeAndLayout.test.tsx](../../../frontend/tests/HomeAndLayout.test.tsx) | 5 | `Button` variants, `FeatureCard` `eager`/`high` priority vs `lazy`, `Home` hero & CTAs, `MainLayout` conditional footer, `Navbar` auth menu. |
| [ResearchInput.test.tsx](../../../frontend/tests/ResearchInput.test.tsx) | 3 | Disabled submit when empty/loading & trimmed query submission, `PaperGrid` selection, `SynthesisReportViewer` rendering. |
| [ReviewChat.test.tsx](../../../frontend/tests/ReviewChat.test.tsx) | 3 | Sidebar session loading/filtering/collapsing, disabled Send while loading, Markdown + citation popover, `429` error handling. |
| [Dashboard.test.tsx](../../../frontend/tests/Dashboard.test.tsx) | 17 | Dashboard tab routing, HITL approval navigation (`?tab=papers`), failed-review retry routing. |
| [PastReviews.test.tsx](../../../frontend/tests/PastReviews.test.tsx) | 4 | Past review listing, failed-stage metadata preservation, Resume button callbacks. |
| [ReviewDetail.test.tsx](../../../frontend/tests/ReviewDetail.test.tsx) | 8 | REST review loading, failed-stage recovery UI, retry remounting, Report/Graph view switching. |
| [DownstreamProgress.test.tsx](../../../frontend/tests/DownstreamProgress.test.tsx) | 6 | Downstream pipeline stepper UI states. |
| [RetryBanner.test.tsx](../../../frontend/tests/RetryBanner.test.tsx) | 17 | Retry banner messages, stage labels, retry button callbacks. |
| [CitationKnowledgeGraph.test.tsx](../../../frontend/tests/CitationKnowledgeGraph.test.tsx) | 11 | D3 force graph mounting, node/link stats, cluster colors, empty/error states. |

> *Post-`TEST-09` update:* PR #179 also added [localPreview.test.tsx](../../../frontend/tests/localPreview.test.tsx) and expanded `CitationKnowledgeGraph.test.tsx`.

### 3.3 Frontend File-by-File V8 Coverage (`frontend/final_coverage.txt`)

| File (`frontend/src/...`) | % Stmts | % Branch | % Funcs | % Lines |
| :--- | :---: | :---: | :---: | :---: |
| `context/AuthContext.tsx` | 100 | 100 | 100 | 100 |
| `components/auth/AuthCard.tsx` | 100 | 100 | 100 | 100 |
| `components/auth/ProtectedRoute.tsx` | 100 | 100 | 100 | 100 |
| `components/FeatureCard.tsx` | 100 | 100 | 100 | 100 |
| `components/Footer.tsx` | 100 | 100 | 100 | 100 |
| `components/HowItWorksSection.tsx` | 100 | 100 | 100 | 100 |
| `components/pipeline/types.ts` | 100 | 100 | 100 | 100 |
| `layouts/MainLayout.tsx` | 100 | 100 | 100 | 100 |
| `lib/utils.ts` | 100 | 100 | 100 | 100 |
| `pages/Home.tsx` | 100 | 100 | 100 | 100 |
| `components/dashboard/SynthesisReportViewer.tsx` | 100 | 69.11 | 100 | 100 |
| `components/dashboard/paper-grid.tsx` | 100 | 74.24 | 100 | 100 |
| `components/Button.tsx` | 100 | 81.81 | 100 | 100 |
| `components/Hero.tsx` | 100 | 50 | 100 | 100 |
| `components/pipeline/RetryBanner.tsx` | 97.14 | 97.5 | 100 | 100 |
| `components/pipeline/DownstreamProgress.tsx` | 95.45 | 76.78 | 83.33 | 95.23 |
| `lib/api.ts` | 93.51 | 87.5 | 84 | 97.02 |
| `pages/Login.tsx` | 91.3 | 66.66 | 83.33 | 91.3 |
| `pages/Signup.tsx` | 89.28 | 60 | 85.71 | 89.28 |
| `components/ResearchInput.tsx` | 85.71 | 88.46 | 100 | 94.73 |
| `hooks/useReviewWebSocket.ts` | 81.32 | 64.7 | 96.42 | 82.09 |
| `pages/ReviewDetail.tsx` | 73.88 | 60.4 | 70 | 75.59 |
| `components/dashboard/MethodologyMatrix.tsx` | 73.07 | 56.81 | 88.23 | 78.72 |
| `components/graph/CitationKnowledgeGraph.tsx` | 71.82 | 59.63 | 81.08 | 73.48 |
| `components/chat/ReviewChat.tsx` | 69.63 | 59.74 | 63.88 | 73.64 |
| `components/Navbar.tsx` | 68.83 | 60.25 | 60.86 | 68.05 |
| `pages/AuthCallback.tsx` | 63.71 | 47.94 | 100 | 72.16 |
| `components/dashboard/PastReviewsView.tsx` | 62.12 | 49.35 | 61.9 | 67.85 |
| `components/dashboard/ReferenceCard.tsx` | 60 | 57.14 | 100 | 71.42 |
| `components/chat/ChatMarkdown.tsx` | 55.55 | 69.44 | 32.14 | 55.17 |
| `components/PaperSummaryCard.tsx` | 52.17 | 61.76 | 28.57 | 52.17 |
| `lib/authRedirect.ts` | 50 | 34.61 | 100 | 50 |
| `pages/Dashboard.tsx` | 45.95 | 45.34 | 38.46 | 46.93 |
| `hooks/useDownstreamWebSocket.ts` | 42.59 | 37.82 | 54.05 | 43.96 |
| `components/ExpandedPaperModal.tsx` | 25.92 | 15 | 20 | 24 |
| `components/auth/SocialLoginButtons.tsx` | 15.15 | 30.43 | 33.33 | 16.12 |
| `App.tsx`, `vite-env.d.ts`, `ResearchProgress.tsx`, `StageCard.tsx`, `StageTimelineNode.tsx` | 0 | 0–100 | 0 | 0 |
| **All Files (Total)** | **65.19** | **54.44** | **66.86** | **67.32** |
