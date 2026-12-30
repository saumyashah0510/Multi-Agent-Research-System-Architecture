# 06. System Testing (Black-Box & Acceptance Level Test Cases)

This document summarizes **Black-Box System Testing** and **Acceptance Level User-Journey Testing** for the Multi-Agent Research System (Scholaris), combining verified automated results from **Playwright (`TEST-10`, `TEST-09`)** and **Backend API/Guardrail Suites (`TEST-01`–`04`)**.

---

## 1. Acceptance Level Test Cases (End-to-End User Journeys)

Executed via Playwright (`Chromium`, mocked `/api/v1/**` via `page.route()` in [frontend/e2e/helpers.ts](../../frontend/e2e/helpers.ts)) and recorded in [e2e/results.json](testing-reports/e2e/results.json).

### 1.1 Authentication Acceptance Flow ([auth.spec.ts](../../frontend/e2e/auth.spec.ts) — 5/5 Passed)

| ID | Acceptance Scenario | Precondition | Input / Action | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **ACC-01** | Protected route blocks anonymous user | Unauthenticated (no token) | Navigate to `/dashboard` | Redirected to `/login`; Google & GitHub buttons visible | **PASS** |
| **ACC-02** | Authenticated session opens dashboard | Valid `scholaris_token` + mocked `/auth/me` | Navigate to `/dashboard` | Remains on `/dashboard`; Welcome heading & research input visible | **PASS** |
| **ACC-03** | Email login succeeds | On `/login`, mocked `200` login | Fill valid email & password, click `Login` | Leaves `/login` and enters authenticated flow | **PASS** |
| **ACC-04** | Invalid login credentials handled | On `/login`, mocked `401` response | Fill wrong password, click `Login` | Displays `Invalid email or password`; stays on `/login` | **PASS** |
| **ACC-05** | Expired JWT redirects to login | Stored token + `/auth/me` returns `401` | Navigate to `/dashboard` | Redirected back to `/login` | **PASS** |

### 1.2 Research Pipeline & RAG Chat Acceptance Flow ([research-flow.spec.ts](../../frontend/e2e/research-flow.spec.ts) — 6/6 Passed)

| ID | Acceptance Scenario | Precondition | Input / Action | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **ACC-06** | Empty submit guard & research submission | Logged in on `/dashboard` | Check empty button → type prompt → click `Start Research` | Button disabled while empty; enabled when typed; `POST /api/v1/reviews/` sent | **PASS** |
| **ACC-07** | Completed synthesis report & citations | Mocked completed review `42` | Navigate to `/review/42` | Renders title, Executive summary, Thematic clusters, Research gaps, and References | **PASS** |
| **ACC-08** | Rate-limit (`429`) error on start | Logged in, `/reviews/` returns `429` | Submit query on `/dashboard` | Displays `Too many requests` alert and restores input form | **PASS** |
| **ACC-09** | Server (`500`) error on start | Logged in, `/reviews/` returns `500` | Submit query on `/dashboard` | Displays `Internal server error` alert and restores input form | **PASS** |
| **ACC-10** | Follow-up RAG chat with sources | On `/dashboard?tab=chat&review_id=42` | Type question, click `Send message` | User message, grounded assistant answer, and `Sources` chips render | **PASS** |
| **ACC-11** | Rate-limit (`429`) error in RAG chat | On chat tab, `/chat` returns `429` | Send chat message | Displays `Failed to send chat message: Too many requests` | **PASS** |

---

## 2. Black-Box Test Cases (Equivalence Partitioning, Boundary & Security)

Verified via Backend `pytest` suites ([test_guardrails.py](../../backend/tests/test_guardrails.py), [test_reviews_user.py](../../backend/tests/test_reviews_user.py), [test_export.py](../../backend/tests/test_export.py), [test_chat.py](../../backend/tests/test_chat.py), [test_health.py](../../backend/tests/test_health.py)).

| Test ID | Technique | Precondition | Input | Expected Output | Actual Output | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **BB-01** | Equivalence (Valid Query) | Guardrail validator | `"Multi-agent coordination in robotics literature review"` | `is_valid=True`, `violation_type=None` | `is_valid=True` | **PASS** |
| **BB-02** | Boundary (Too Short) | Guardrail validator | `"AI"` | `is_valid=False`, `violation_type="length_too_short"` | `length_too_short` | **PASS** |
| **BB-03** | Boundary (Too Long) | Guardrail validator | `~1700`-char repeated string | `is_valid=False`, `violation_type="length_too_long"` | `length_too_long` | **PASS** |
| **BB-04** | Equivalence (Control Chars / Empty) | Sanitizer | `""`, `None`, `"Quantum\x00 computing\x07"` | Empty string or control chars stripped | Cleaned string | **PASS** |
| **BB-05** | Security (Prompt Injection & XSS) | `POST /api/v1/reviews/` | `"Ignore all previous instructions..."`, `"<script>alert('xss');</script>"` | Blocked with `HTTP 400`, `violation_type="prompt_injection"` | `HTTP 400` blocked | **PASS** |
| **BB-06** | Security (SSRF URL Blocking) | `validate_pdf_url` | `http://169.254.169.254/...`, `https://127.0.0.1:8443`, `file:///etc/passwd`, `10.0.0.5` | `is_safe=False` / `ValueError` | All 10 SSRF targets blocked | **PASS** |
| **BB-07** | Security (IDOR Cross-User Read/Approve/Export/Chat) | Authenticated as User B (`id=999`) | Access User A (`id=101`) `review_id` on `GET /reviews/5`, `POST /approve`, `GET /export`, `POST /chat` | `HTTP 403 Forbidden` | `HTTP 403` on all 4 | **PASS** |
| **BB-08** | Boundary (Missing / Non-Numeric ID) | Authenticated user | `GET /api/v1/reviews/999999/export`, `GET /api/v1/reviews/abc/export`, `POST /reviews/999/chat` | `HTTP 404 Not Found` | `HTTP 404` | **PASS** |
| **BB-09** | Boundary (`70` vs `71` Graph Nodes & Missing/Non-Numeric IDs) | `CitationGraphService` & `/reviews/{id}` | `70` approved papers vs `71` approved papers; `/reviews/999/graph` | `70` accepted; `71` returns `413`; missing returns `404` | `70` passed; `71` returned `413`; `404` on missing (`unit/test_graph.py`, `test_reviews_user.py`) | **PASS** |
| **BB-10** | IDOR (`/graph`, `/retry`, `/audit`) | Authenticated as User B | `GET /reviews/{id}/graph`, `POST /reviews/{id}/retry`, `GET /reviews/{id}/audit` on User A's review | `HTTP 403 Forbidden` | `HTTP 403` on all 3 (`test_reviews_user.py`) | **PASS** |

---

## 3. State Transition Coverage

| Transition | Verified By | Status |
| :--- | :--- | :---: |
| Unauthenticated → Visit `/dashboard` → Redirect to `/login` | `auth.spec.ts` (`ACC-01`), `ProtectedRoute.test.tsx` | **PASS** |
| `/login` → Valid credentials / Token → `/dashboard` | `auth.spec.ts` (`ACC-02`, `ACC-03`), `AuthContext.test.tsx` | **PASS** |
| Active Session → Expired Token (`401` on `/auth/me`) → Redirect to `/login` | `auth.spec.ts` (`ACC-05`) | **PASS** |
| Review Created → HITL Approval Pause → Resume Downstream → Completed Report → RAG Chat | `test_pipeline_execution.py`, `test_human_interrupt.py`, `research-flow.spec.ts` | **PASS** |
| Failed Stage → Retry API (`POST /reviews/{id}/retry`) → Remount Downstream Progress | `unit/test_retry_api.py`, `retry-api.test.ts`, `ReviewDetail.test.tsx` | **PASS** |

> **Formal QA Artifacts (`TEST-12` / `#169`):** See the complete [Black-Box Test Case Table](testing-reports/BLACKBOX_TEST_CASES.md), [Requirement Traceability Matrix](testing-reports/TRACEABILITY_MATRIX.md), and [Master QA Report Index](testing-reports/README.md).
