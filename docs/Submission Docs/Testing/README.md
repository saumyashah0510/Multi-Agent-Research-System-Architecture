# Testing & Quality Assurance Documentation (IT314 Submission)

This directory contains GitHub-renderable Markdown reports covering every **IT314 Software Engineering** testing category for the **Multi-Agent Research System (Scholaris)**, distilled from raw `.txt`, `.json`, and `.html` test outputs.

---

## 1. Documentation Index (By IT314 Testing Category)

| # | IT314 Testing Category | Document | Current Status | Verified Summary |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Unit Testing, White-Box Testing & Code Coverage** | [01_UNIT_AND_WHITEBOX_TESTING.md](./01_UNIT_AND_WHITEBOX_TESTING.md) | **Frontend: Done (`TEST-07`, `TEST-08`)**<br>**Backend: Baseline Done (`TEST-01`–`04`), Expansion Pending (`TEST-05`)** | • **Backend (`pytest`):** 375 passed, 4 skipped (local DB/Redis), **72%** baseline branch+statement coverage (`4,464` stmts, `1,650` branches) + PR #157 `+689` audit test lines<br>• **Frontend (`Vitest`):** **15/15** test files (**122/122** tests) passed; **65.19%** Stmts, **54.44%** Branches, **66.86%** Funcs, **67.32%** Lines |
| **2** | **System Testing (Black-Box & Acceptance)** | [02_SYSTEM_TESTING.md](./02_SYSTEM_TESTING.md) | **Automated Acceptance & API Cases: Done**<br>**Formal RTM Sign-Off: Pending (`TEST-12`)** | • **Playwright Acceptance:** 11 E2E user-journey & error tests passed (`auth.spec.ts`, `research-flow.spec.ts`)<br>• **Backend Black-Box:** Equivalence, boundary, IDOR (`403`), SSRF, and prompt-injection tests passing |
| **3** | **GUI Testing (Responsive & Accessibility)** | [03_GUI_TESTING.md](./03_GUI_TESTING.md) | **Done (`TEST-10`, `TEST-09`)** | • **41/41** Playwright tests passed (`results.json`)<br>• **18** full-page screenshots (`1440×900`, `768×1024`, `375×812`)<br>• **30/30** WCAG 2.2 AA `@axe-core/playwright` scans: **0 violations** |
| **4** | **Mutation Testing** | [04_MUTATION_TESTING.md](./04_MUTATION_TESTING.md) | **Frontend: Done (`TEST-09`)**<br>**Backend: Pending (`TEST-06`)** | • **Frontend (`StrykerJS` on `src/lib/api.ts`):** **67.76%** total / **70.39%** covered mutation score (`144` killed, `1` timeout, `61` survived, `8` no coverage, `70` ignored out of `284` mutants) |
| **5** | **Non-Functional Testing (Perf, Load & Security)** | [05_NON_FUNCTIONAL_TESTING.md](./05_NON_FUNCTIONAL_TESTING.md) | **Frontend Perf/Sec + Backend SAST: Done**<br>**`pip-audit` & `Locust` Load: Pending (`TEST-06`, `TEST-11`)** | • **Lighthouse (`localhost:4173`):** Perf **88**, A11y **100**, Best Practices **96**, SEO **92**, LCP **2.5 s** (`~2.45 s`), CLS **0.058**<br>• **Security:** Bandit SAST (`0` failing findings), `dist/` bundle (`0` secrets), `npm audit` (0 high/critical; 7 tracked advisories) |

---

## 2. Mocking & Free-Tier Testing Strategy

Automated suites isolate paid/rate-limited third-party APIs (`Gemini`, `Groq`, `Google/GitHub OAuth`, `ArXiv`, `PubMed`) using deterministic mocks so CI and local test runs stay fast, reproducible, and free of API quota exhaustion:

- **Backend (`pytest`):** `genai.Client` is patched with deterministic fixtures (`"mock-gemini-key"`), [conftest.py](../../../backend/tests/conftest.py) clears `GROQ_API_KEY` and overrides Redis rate limiters for unit tests, and GitHub Actions CI spins up disposable `pgvector/pg16` and `redis:7-alpine` containers.
- **Frontend Unit (`Vitest`):** HTTP requests use `vi.stubGlobal("fetch", ...)` and WebSockets are stubbed per test.
- **Browser E2E / GUI (`Playwright`):** [helpers.ts](../../../frontend/e2e/helpers.ts) intercepts `/api/v1/**` via `page.route()` and stubs WebSocket connections, enabling deterministic testing of `401`, `422`, `429`, and `500` responses.

---

## 3. Remaining Issues & How They Update These Docs

| GitHub Issue | Scope Remaining | Docs to Update Upon Completion |
| :--- | :--- | :--- |
| **`TEST-05` (#162)** | Backend coverage expansion (`chat_service.py`, `search_service.py`, `vector_service.py`, `pdf_service.py`, `ws.py`), `/graph` & `/retry` IDOR, SQLi/tampered URLs, exact `min-1`/`max+1` boundaries | [01_UNIT_AND_WHITEBOX_TESTING.md](./01_UNIT_AND_WHITEBOX_TESTING.md), [02_SYSTEM_TESTING.md](./02_SYSTEM_TESTING.md), [README.md](./README.md) |
| **`TEST-06` (#163)** | Backend scoped mutation testing (`guardrails.py` via `cosmic-ray` / `mutmut`) + `bandit_report.txt` & `pip_audit_report.txt` | [04_MUTATION_TESTING.md](./04_MUTATION_TESTING.md), [05_NON_FUNCTIONAL_TESTING.md](./05_NON_FUNCTIONAL_TESTING.md), [README.md](./README.md) |
| **`TEST-11` (#168)** | Lightweight `Locust` load test (`10–15` users, `30–60s`, non-AI endpoints) + optional OWASP ZAP baseline scan | [05_NON_FUNCTIONAL_TESTING.md](./05_NON_FUNCTIONAL_TESTING.md), [README.md](./README.md) |
| **`TEST-12` (#169)** | Final Requirement Traceability Matrix (`TRACEABILITY_MATRIX.md`), complete Black-Box table sign-off, and final submission status | [02_SYSTEM_TESTING.md](./02_SYSTEM_TESTING.md), [README.md](./README.md) |

---

## 4. Raw Supporting Artifacts in `docs/testing-reports/`
- **Backend:** [backend/baseline_coverage.txt](../../testing-reports/backend/baseline_coverage.txt)
- **Frontend:** [frontend/baseline_coverage.txt](../../testing-reports/frontend/baseline_coverage.txt), [frontend/final_coverage.txt](../../testing-reports/frontend/final_coverage.txt), [frontend/npm_audit.txt](../../testing-reports/frontend/npm_audit.txt), [frontend/bundle_security_check.txt](../../testing-reports/frontend/bundle_security_check.txt), [frontend/lighthouse_report.html](../../testing-reports/frontend/lighthouse_report.html), [frontend/stryker_mutation.html](../../testing-reports/frontend/stryker_mutation.html)
- **E2E / GUI / A11y:** [e2e/results.json](../../testing-reports/e2e/results.json), 18 viewport screenshots (`e2e/*.png`), and 30 Axe JSON reports (`e2e/accessibility/*.json`)
