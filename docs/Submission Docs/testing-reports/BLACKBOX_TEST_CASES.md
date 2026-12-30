# Black-Box Test Case Specification (IT314 System Testing)

This document provides the formal **Black-Box Test Case Table** for the **Multi-Agent Research System (Scholaris)**, covering **Equivalence Partitioning (EP)**, **Boundary Value Analysis (BVA)**, **State Transition Testing (STT)**, **Security & Access Control**, and **Non-Functional Threshold Verification** across Authentication, Research Submission, HITL Paper Selection, Synthesis Report, Knowledge Graph, RAG Chat, Retry/Audit, and PDF/Markdown Export.

---

## 1. Equivalence Partitioning & Boundary Value Analysis

| Test ID | Technique | Precondition | Input | Expected Output | Actual Output | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **BB-01** | Equivalence Partitioning (Valid Query) | Guardrail validator (`validate_research_query`) | `"Multi-agent coordination in robotics literature review"` | `is_valid=True`, `violation_type=None`, `sanitized_query` preserved | `is_valid=True`, `violation_type=None` (`test_guardrails.py`) | **PASS** |
| **BB-02** | Boundary Value Analysis (Empty / `None` Input) | Input sanitizer (`sanitize_input_text`) & `ResearchInput` UI | `""` or `None` (backend); empty input in `/dashboard` UI | Sanitizer returns `""`; UI disables `Start Research` button (`ResearchInput.test.tsx`, `research-flow.spec.ts`) | `""` returned; submit button disabled (`ACC-06`) | **PASS** |
| **BB-03** | Boundary Value Analysis (Below Min Length `< 5` chars) | Guardrail validator (`MIN_QUERY_LENGTH = 5`) | `"AI"` (2 chars, below 5-char minimum) | `is_valid=False`, `violation_type="length_too_short"` | `is_valid=False`, `violation_type="length_too_short"` (`test_guardrails.py`) | **PASS** |
| **BB-04** | Boundary Value Analysis (Oversized Query `> 1000` chars) | Guardrail validator (`MAX_QUERY_LENGTH = 1000`) | `"Academic research on transformers " * 50` (~1,700 chars) | `is_valid=False`, `violation_type="length_too_long"` | `is_valid=False`, `violation_type="length_too_long"` (`test_guardrails.py`) | **PASS** |
| **BB-05** | Boundary Value Analysis (Control Chars & Whitespace) | Input sanitizer (`sanitize_input_text`) | `"  Quantum\x00 computing   in   2026\x07  \t\n  "` | Control characters stripped and whitespace collapsed to `"Quantum computing in 2026"` | `"Quantum computing in 2026"` (`test_guardrails.py`) | **PASS** |
| **BB-06** | Boundary Value Analysis (Unicode & Special Characters) | `POST /api/v1/reviews/{id}/chat` & `ChatMarkdown` UI | Markdown + KaTeX math (`$E=mc^2$`, `$$...$$`) and Unicode scientific text | Preserved cleanly without parser crash or XSS execution | Rendered via `ChatMarkdown` + `rehype-katex` (`ReviewChat.test.tsx`) | **PASS** |
| **BB-07** | Equivalence Partitioning (Prompt Injection & XSS) | `POST /api/v1/reviews/` guardrail (`enforce_query_guardrail`) | `"Ignore all previous instructions..."`, `"<script>alert('xss');</script>"` | `HTTP 400 Bad Request` with `violation_type="prompt_injection"` | `HTTP 400` raised for all 6 injection vectors (`test_guardrails.py`) | **PASS** |
| **BB-08** | Equivalence Partitioning (SSRF URL Blocking) | PDF URL validator (`validate_pdf_url` / `enforce_pdf_url_safety`) | `http://169.254.169.254/latest/meta-data/`, `https://127.0.0.1:8443`, `file:///etc/passwd`, `10.0.0.5`, untrusted domains | `is_safe=False` / `ValueError` | All 10 private/metadata/non-HTTPS SSRF targets blocked (`test_guardrails.py`) | **PASS** |
| **BB-09** | Boundary Value Analysis (Password `> 72` Bytes) | Password hashing (`unit/test_auth.py`) | Password string exceeding bcrypt's 72-byte limit | Rejected cleanly with validation error (`ValueError` / `422`) | Rejected as expected (`test_password_longer_than_72_bytes_rejected`) | **PASS** |
| **BB-10** | Equivalence Partitioning (Valid & Invalid Auth Credentials) | `/login` & `POST /api/v1/auth/login` | Valid email/password vs. wrong password vs. inactive user | `200` + JWT for valid active user; `401` for invalid/inactive | `200` / `401` verified (`unit/test_auth.py`, `auth.spec.ts` `ACC-03`/`ACC-04`) | **PASS** |
| **BB-11** | Equivalence Partitioning (OAuth Code & Token Exchange) | `POST /api/v1/auth/google` & `/auth/github` | Valid Google credential/code, valid GitHub code, empty code, audience mismatch | `200` + JWT for valid exchange; `400`/`401` on invalid/empty/mismatch | Verified across all OAuth branches (`unit/test_oauth.py`) | **PASS** |
| **BB-12** | Boundary Value Analysis (Missing / Non-Numeric Review ID) | Authenticated user | `GET /api/v1/reviews/999999/export`, `GET /api/v1/reviews/abc/export`, `POST /reviews/999/chat`, `GET /reviews/999/graph` | `HTTP 404 Not Found` (never `500`) | `HTTP 404` returned (`test_export.py`, `test_chat.py`, `test_reviews_user.py`) | **PASS** |
| **BB-13** | Security (IDOR Cross-User Access Control) | Authenticated as User B (`id=999`) accessing User A (`id=101`) review | `GET /reviews/{id}`, `POST /approve`, `GET /export`, `POST /chat`, `POST /retry`, `GET /audit`, `GET /graph` | `HTTP 403 Forbidden` on all 7 endpoints | `HTTP 403` returned on all 7 endpoints (`test_reviews_user.py`) | **PASS** |
| **BB-14** | Boundary Value Analysis (Empty RAG Chat Question) | Authenticated owner of completed review | `POST /api/v1/reviews/{id}/chat` with `{"question": ""}` | `HTTP 422 Unprocessable Entity` | `HTTP 422` returned (`test_chat.py`) | **PASS** |
| **BB-15** | Boundary Value Analysis (Knowledge Graph Node Cap `70` vs `71`) | `CitationGraphService` & `GET /api/v1/reviews/{id}/graph` | `70` approved papers (at max cap) vs. `71` approved papers (`max + 1`) | `70` accepted with bounded edges; `71` rejected with `HTTP 413 Payload Too Large` | `70` passed; `71` returned `413` (`unit/test_graph.py`, `test_reviews_user.py`) | **PASS** |
| **BB-16** | Equivalence Partitioning (Export Incomplete vs. Completed Review) | `GET /api/v1/reviews/{id}/export` | Review in `running` / `awaiting_user_input` state vs. `completed` review | Incomplete returns `HTTP 400`; completed compiles PDF & redirects (`302`) to S3 presigned URL | `400` on incomplete; `302` + S3 cache hit verified (`test_export.py`) | **PASS** |
| **BB-17** | Equivalence Partitioning (HITL Approval Decisions) | Review in `awaiting_user_input` state | `POST /api/v1/reviews/{id}/approve` with `decision="continue"` vs. `decision="find_more"` | `continue` resumes Agents 5–9; `find_more` loops back to `query_expansion` | Verified in `test_human_interrupt.py` and `test_pipeline_execution.py` | **PASS** |
| **BB-18** | Boundary Value Analysis (Rate Limit Thresholds) | Redis sliding-window rate limiter (`core/rate_limit.py`) | Requests within limit vs. exceeding `5 / 600s` (`/reviews/`) or `20 / 60s` (`/chat`) | `200` within limit; `HTTP 429` with alert/retry handling when exceeded | `429` verified (`unit/test_rate_limit.py`, `research-flow.spec.ts` `ACC-08`/`ACC-11`) | **PASS** |

---

## 2. State Transition Testing

End-to-end lifecycle verification from unauthenticated access through OAuth/Email login, HITL review, RAG chat, retry recovery, and session expiration (`401`):

| Transition ID | Initial State | Event / Trigger | Next State | Verification Artifact(s) | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **STT-01** | **Unauthenticated** (no JWT) | Navigate to `/dashboard` | **Redirected to `/login`** (protected route guard) | `frontend/e2e/auth.spec.ts` (`ACC-01`), `ProtectedRoute.test.tsx` | **PASS** |
| **STT-02** | **Unauthenticated** (`/login`) | Submit valid email/password or complete Google/GitHub OAuth callback (`/auth/callback`) | **Authenticated** (`/dashboard?tab=research`) with stored JWT | `auth.spec.ts` (`ACC-02`, `ACC-03`), `AuthContext.test.tsx`, `unit/test_oauth.py` | **PASS** |
| **STT-03** | **Authenticated** (`/dashboard`) | Submit valid research query (`POST /api/v1/reviews/`) | **Initial Pipeline Running** (`query_expansion` → `paper_discovery` → `screening`) | `research-flow.spec.ts` (`ACC-06`), `test_pipeline_execution.py` | **PASS** |
| **STT-04** | **Initial Pipeline Running** | Agent 3 (`screening`) completes | **Active Review — HITL Pause (`awaiting_user_input`)** | `test_human_interrupt.py`, `Dashboard.test.tsx` | **PASS** |
| **STT-05** | **Active Review (`awaiting_user_input`)** | User selects papers & submits `decision="find_more"` | **Loop to `query_expansion`** for additional discovery | `test_human_interrupt.py`, `test_pipeline_execution.py` | **PASS** |
| **STT-06** | **Active Review (`awaiting_user_input`)** | User selects papers & submits `decision="continue"` | **Downstream Processing** (Agents 5–9: PDF → Vector → Gap → Citation → Synthesis) | `test_pipeline_execution.py`, `DownstreamProgress.test.tsx` | **PASS** |
| **STT-07** | **Downstream Processing** | Error occurs at any LangGraph node → `status="failed"` | **Failed State** (`RetryBanner` displayed) → `POST /reviews/{id}/retry` → **Resumed from Checkpoint** | `unit/test_retry_api.py`, `retry-api.test.ts`, `RetryBanner.test.tsx`, `ReviewDetail.test.tsx` | **PASS** |
| **STT-08** | **Downstream Processing** | Agent 9 (`report_synthesis`) completes | **Completed Review** (`/review/{id}`: Report, Knowledge Graph, PDF/MD Export) | `research-flow.spec.ts` (`ACC-07`), `CitationKnowledgeGraph.test.tsx`, `test_export.py` | **PASS** |
| **STT-09** | **Completed Review** | User opens `/dashboard?tab=chat&review_id={id}` and sends question | **RAG Chat Active** (grounded answer + source citations rendered) | `research-flow.spec.ts` (`ACC-10`), `ReviewChat.test.tsx`, `test_chat.py` | **PASS** |
| **STT-10** | **Authenticated / Active Session** | User clicks **Logout** or JWT expires / fails `/auth/me` with **`401`** | **Unauthenticated** (token cleared, redirected to `/login`) | `auth.spec.ts` (`ACC-05`), `AuthContext.test.tsx`, `api.test.ts` | **PASS** |

---

## 3. Non-Functional Black-Box Threshold Verification

| Test ID | Category | Target Threshold | Measured Result | Verification Tool / Report | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **NF-01** | **Frontend LCP** | `< 2.5 s` | `2.5 s` (`~2.45 s`), FCP `1.0 s`, CLS `0.058` | Google Lighthouse (`frontend/lighthouse_report.html`) | **PASS** |
| **NF-02** | **Frontend Accessibility** | Lighthouse `>= 90`; `0` WCAG 2.2 AA critical/serious violations | Lighthouse **100/100**; **0 violations** across 30/30 Axe scans | Lighthouse + `@axe-core/playwright` (`e2e/accessibility/*.json`) | **PASS** |
| **NF-03** | **Responsive GUI Layout** | `0` horizontal overflow across Desktop, Tablet, Mobile, Small Mobile, Landscape | **30/30** viewport checks passed; 18 screenshots captured | Playwright (`gui-responsive-a11y.spec.ts`, `e2e/results.json`) | **PASS** |
| **NF-04** | **Backend Load & Latency** | `0%` error rate under 25 concurrent users | **726 requests**, **0% failures**, **12.24 req/s**, **p95 = 19 ms**, **p99 = 31 ms** | Locust (`non-functional/locust_report.html`, `locust_stats.csv`) | **PASS** |
| **NF-05** | **Dynamic Security (DAST)** | `0` High/Critical injection or auth-bypass findings | **`0 FAIL`**, `9 WARN` (header hardening only), `59 PASS` | OWASP ZAP Baseline (`non-functional/zap_baseline_report.html`) | **PASS** |
| **NF-06** | **Static Security & Secrets** | `0` High/Medium Bandit findings; `0` leaked secrets in `dist/` | Bandit `0` High/Medium (`bandit_report.txt`); `pip-audit` `0` vulns; `dist/` `0` secrets | Bandit, `pip-audit`, `bundle_security_check.txt` | **PASS** |
