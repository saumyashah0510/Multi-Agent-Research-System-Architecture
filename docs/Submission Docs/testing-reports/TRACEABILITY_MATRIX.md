# Requirement Traceability Matrix (RTM)

This matrix traces every **Functional Requirement (`FR-01`–`FR-15`)**, **Non-Functional Requirement (`NFR-01`–`NFR-08`)**, and **Use Case (`UC-01`–`UC-08`)** defined in [01_Requirements_and_User_Stories.md](../Submission%20Docs/01_Requirements_and_User_Stories.md) to its corresponding **Test Case IDs**, **Automated Test Files / Tools**, and **Verification Status**.

---

## 1. Functional Requirements Traceability (`FR-01` – `FR-15`)

| Req ID | Requirement Title | Use Case(s) | Test Case ID(s) | Automated Test File(s) / Tool | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **FR-01** | Email & Password Authentication (`register`, `login`, `me`, `bcrypt`, JWT) | `UC-01` | `BB-09`, `BB-10`, `STT-01`, `STT-02`, `STT-10`, `ACC-01`–`ACC-05` | `backend/tests/unit/test_auth.py`, `frontend/tests/AuthContext.test.tsx`, `ProtectedRoute.test.tsx`, `frontend/e2e/auth.spec.ts` | **PASS** |
| **FR-02** | OAuth 2.0 Social Login (Google ID token/code + GitHub code) | `UC-01` | `BB-11`, `STT-02` | `backend/tests/unit/test_oauth.py`, `frontend/tests/ProtectedRoute.test.tsx`, `frontend/tests/api.test.ts` | **PASS** |
| **FR-03** | Multi-Tenant Review Ownership & Access Control (`403` IDOR prevention) | `UC-01`–`UC-08` | `BB-13` | `backend/tests/test_reviews_user.py` (all 7 review endpoints return `403` for non-owners) | **PASS** |
| **FR-04** | Input Guardrails (length, control chars, prompt injection, XSS) | `UC-02` | `BB-01`–`BB-05`, `BB-07` | `backend/tests/test_guardrails.py`, `frontend/tests/ResearchInput.test.tsx`, `frontend/e2e/research-flow.spec.ts` (`ACC-06`) | **PASS** |
| **FR-05** | Query Expansion & Domain Classification (Agent 1) | `UC-02` | `STT-03`, `STT-05` | `backend/tests/test_query_expansion.py`, `backend/tests/test_pipeline_execution.py` | **PASS** |
| **FR-06** | Multi-Source Academic Discovery, Deduplication & ArXiv→OpenAlex Fallback (Agent 2) | `UC-02` | `STT-03` | `backend/tests/test_discovery.py`, `backend/tests/test_search.py` | **PASS** |
| **FR-07** | Relevance Screening & Full-Text Gatekeeper with Gemini→Groq Cascade (Agent 3) | `UC-02` | `STT-03`, `STT-04` | `backend/tests/test_screening.py`, `backend/tests/test_groq_service.py` | **PASS** |
| **FR-08** | Human-in-the-Loop Approval & `continue` / `find_more` Loop (Agent 4) | `UC-03` | `BB-17`, `STT-04`, `STT-05`, `STT-06` | `backend/tests/test_human_interrupt.py`, `backend/tests/test_pipeline_execution.py`, `frontend/tests/Dashboard.test.tsx` | **PASS** |
| **FR-09** | Multi-Source Full-Text PDF Extraction, SSRF Validation & S3 Caching (Agent 5) | `UC-03` | `BB-08`, `STT-06` | `backend/tests/test_pdf_extractor.py`, `backend/tests/test_pdf.py`, `backend/tests/test_guardrails.py` | **PASS** |
| **FR-10** | Vector Chunking & `pgvector` 384D Embedding Indexing (Agent 6) | `UC-03` | `STT-06` | `backend/tests/test_vector_embedding.py`, `backend/tests/test_vector.py` | **PASS** |
| **FR-11** | Methodology Matrix, Gap Analysis & Citation Verification (Agents 7 & 8) | `UC-03` | `STT-06`, `ACC-07` | `backend/tests/test_gap_analysis.py`, `backend/tests/test_citation_verifier.py`, `frontend/e2e/research-flow.spec.ts` | **PASS** |
| **FR-12** | Structured Synthesis Report, Markdown Export & S3-Cached PDF Export (Agent 9) | `UC-06` | `BB-12`, `BB-16`, `STT-08`, `ACC-07` | `backend/tests/test_report_synthesis.py`, `backend/tests/test_export.py`, `frontend/tests/ResearchInput.test.tsx`, `frontend/e2e/research-flow.spec.ts` | **PASS** |
| **FR-13** | Real-Time WebSocket Streaming (`ws/reviews/{id}`) & Audit Timeline (`GET /audit`) | `UC-04` | `BB-13`, `STT-03`, `STT-06` | `backend/tests/test_ws.py`, `backend/tests/test_redis.py`, `backend/tests/test_streaming_and_chat.py`, `backend/tests/unit/test_audit.py`, `frontend/tests/useReviewWebSocket.test.tsx`, `useDownstreamWebSocket.test.tsx`, `DownstreamProgress.test.tsx` | **PASS** |
| **FR-14** | Persistent LangGraph Checkpointing (`LazyPostgresSaver`) & Mid-Pipeline Retry | `UC-05` | `BB-13`, `STT-07` | `backend/tests/unit/test_checkpointer.py`, `backend/tests/unit/test_retry_api.py`, `frontend/tests/retry-api.test.ts`, `RetryBanner.test.tsx`, `ReviewDetail.test.tsx` | **PASS** |
| **FR-15** | Citation Knowledge Graph (`GET /graph`, D3.js) & Contextual RAG Chat (`POST /chat`) | `UC-07`, `UC-08` | `BB-06`, `BB-12`, `BB-14`, `BB-15`, `STT-08`, `STT-09`, `ACC-10`, `ACC-11` | `backend/tests/unit/test_graph.py`, `backend/tests/test_chat.py`, `frontend/tests/CitationKnowledgeGraph.test.tsx`, `ReviewChat.test.tsx`, `frontend/e2e/research-flow.spec.ts` | **PASS** |

---

## 2. Non-Functional Requirements Traceability (`NFR-01` – `NFR-08`)

| NFR ID | Category | Specification Summary | Test Case / Metric ID(s) | Verification Tool / Test Suite | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **NFR-01** | **Performance & Caching** | Redis search cache (`3600s`), S3 PDF/export caching, frontend LCP `< 2.5s` | `BB-16`, `NF-01`, `NF-04` | `backend/tests/test_search.py`, `test_redis.py`, `test_export.py`, Google Lighthouse (`lighthouse_report.html`), Locust (`locust_report.html`) | **PASS** |
| **NFR-02** | **Real-Time & Responsive UI** | Async WebSocket streaming + responsive layout across Desktop, Tablet, Mobile, Small Mobile, Landscape | `NF-02`, `NF-03` | `frontend/e2e/gui-responsive-a11y.spec.ts` (30/30 layout + 30/30 Axe scans), `useReviewWebSocket.test.tsx`, `useDownstreamWebSocket.test.tsx` | **PASS** |
| **NFR-03** | **Rate Limiting & Quota Protection** | Redis Lua sliding-window (`5/600s` reviews, `20/60s` chat), `X-Forwarded-For`, fail-open | `BB-18`, `ACC-08`, `ACC-11` | `backend/tests/unit/test_rate_limit.py`, `frontend/e2e/research-flow.spec.ts` | **PASS** |
| **NFR-04** | **Fault Tolerance & Fallback** | Gemini → Groq cascade, ArXiv `403` → OpenAlex fallback, `MemorySaver` fallback | `STT-03`, `STT-07` | `backend/tests/test_groq_service.py`, `test_search.py`, `test_chat.py`, `unit/test_checkpointer.py`, `unit/test_retry_api.py` | **PASS** |
| **NFR-05** | **Security & Data Privacy** | `bcrypt`, HS256 JWT, SSRF block, `defusedxml`, IDOR `403`, Bandit, `pip-audit`, `npm audit`, ZAP | `BB-07`–`BB-11`, `BB-13`, `NF-05`, `NF-06` | `test_guardrails.py`, `test_reviews_user.py`, `unit/test_auth.py`, `bandit_report.txt`, `pip_audit_report.txt`, `npm_audit.txt`, `bundle_security_check.txt`, `zap_baseline_report.html` | **PASS** |
| **NFR-06** | **Graph Render Guardrails** | `CitationGraphService` 70-node cap + `HTTP 413` guard | `BB-15` | `backend/tests/unit/test_graph.py`, `backend/tests/test_reviews_user.py` | **PASS** |
| **NFR-07** | **Auditability & Bounded Latency** | Audit DB writes bounded by `5.0s` timeout and isolated from Redis failures | `STT-03`, `STT-06` | `backend/tests/unit/test_audit.py` | **PASS** |
| **NFR-08** | **Maintainability & CI Quality** | Pre-commit & GitHub Actions (`ruff`, `black`, `bandit -ll`, `pytest`, `Vitest`, Mutation) | `MUT-01`, `MUT-02` | `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, Cosmic Ray (`71.43%`), StrykerJS (`67.76%` total / `70.39%` covered) | **PASS** |

---

## 3. Use Case Traceability Summary (`UC-01` – `UC-08`)

| Use Case | Title | Mapped Requirements | Mapped Test Case IDs | Automated Coverage | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **UC-01** | User Authentication & OAuth Login | `FR-01`, `FR-02`, `FR-03` | `BB-09`–`BB-11`, `STT-01`, `STT-02`, `STT-10`, `ACC-01`–`ACC-05` | `unit/test_auth.py`, `unit/test_oauth.py`, `auth.spec.ts`, `AuthContext.test.tsx`, `ProtectedRoute.test.tsx` | **PASS** |
| **UC-02** | Submit Research Query & Initial Screening | `FR-04`–`FR-07`, `NFR-03`–`NFR-05` | `BB-01`–`BB-05`, `BB-07`, `BB-18`, `STT-03`, `ACC-06`, `ACC-08`, `ACC-09` | `test_guardrails.py`, `test_query_expansion.py`, `test_discovery.py`, `test_search.py`, `test_screening.py`, `research-flow.spec.ts` | **PASS** |
| **UC-03** | Human-in-the-Loop Paper Approval / Find More | `FR-08`–`FR-11` | `BB-08`, `BB-17`, `STT-04`–`STT-06` | `test_human_interrupt.py`, `test_pipeline_execution.py`, `test_pdf_extractor.py`, `test_vector_embedding.py`, `test_gap_analysis.py`, `test_citation_verifier.py`, `Dashboard.test.tsx` | **PASS** |
| **UC-04** | Monitor Live Progress & Audit Timeline | `FR-13`, `NFR-02`, `NFR-07` | `BB-13`, `STT-03`, `STT-06` | `test_ws.py`, `test_redis.py`, `unit/test_audit.py`, `useReviewWebSocket.test.tsx`, `useDownstreamWebSocket.test.tsx`, `DownstreamProgress.test.tsx` | **PASS** |
| **UC-05** | Retry Failed Pipeline from Checkpoint | `FR-14`, `NFR-04` | `BB-13`, `STT-07` | `unit/test_checkpointer.py`, `unit/test_retry_api.py`, `retry-api.test.ts`, `RetryBanner.test.tsx`, `ReviewDetail.test.tsx` | **PASS** |
| **UC-06** | View Synthesis Report & Export PDF / Markdown | `FR-12`, `NFR-01` | `BB-12`, `BB-16`, `STT-08`, `ACC-07` | `test_report_synthesis.py`, `test_export.py`, `ResearchInput.test.tsx`, `research-flow.spec.ts` | **PASS** |
| **UC-07** | Explore Knowledge Graph | `FR-15`, `NFR-06` | `BB-12`, `BB-13`, `BB-15`, `STT-08` | `unit/test_graph.py`, `test_reviews_user.py`, `CitationKnowledgeGraph.test.tsx` | **PASS** |
| **UC-08** | Contextual RAG Chat with Review Papers | `FR-15`, `NFR-03`, `NFR-04` | `BB-06`, `BB-12`, `BB-14`, `BB-18`, `STT-09`, `ACC-10`, `ACC-11` | `test_chat.py`, `test_vector.py`, `ReviewChat.test.tsx`, `research-flow.spec.ts` | **PASS** |

---

## 4. Traceability Sign-Off

- **Requirements Covered:** `15 / 15` Functional Requirements (`100%`), `8 / 8` Non-Functional Requirements (`100%`), `8 / 8` Use Cases (`100%`).
- **Unimplemented Scope:** Features explicitly deferred to future releases are documented in [06_Unimplemented_Requirements.md](../Submission%20Docs/06_Unimplemented_Requirements.md).
