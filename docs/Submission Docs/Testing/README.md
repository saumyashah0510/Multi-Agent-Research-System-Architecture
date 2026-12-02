# Testing & Quality Assurance Documentation (IT314 Submission)

This directory contains GitHub-renderable Markdown reports covering every **IT314 Software Engineering** testing category for the **Multi-Agent Research System (Scholaris)**, distilled from raw `.txt`, `.json`, and `.html` test outputs.

---

## 1. Documentation Index (By IT314 Testing Category)

| # | IT314 Testing Category | Document | Current Status | Verified Summary |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Unit Testing, White-Box Testing & Code Coverage** | [01_UNIT_AND_WHITEBOX_TESTING.md](./01_UNIT_AND_WHITEBOX_TESTING.md) | **Done (`TEST-01`–`05`, `TEST-07`, `TEST-08`)** | • **Backend (`pytest`):** **466 passed, 0 failed**, **78%** statement+branch coverage (`4,694` stmts, `1,752` branches)<br>• **Frontend (`Vitest`):** **15/15** test files (**122/122** tests) passed (+ `localPreview.test.tsx`); **65.19%** Stmts, **54.44%** Branches, **66.86%** Funcs, **67.32%** Lines |
| **2** | **System Testing (Black-Box & Acceptance)** | [02_SYSTEM_TESTING.md](./02_SYSTEM_TESTING.md) | **Done (`TEST-10`, `TEST-12`)** | • **Playwright Acceptance:** 11 E2E user-journey & error tests passed (`auth.spec.ts`, `research-flow.spec.ts`)<br>• **Backend Black-Box & RTM:** Equivalence, boundary, state transitions, IDOR (`403`), SSRF, prompt-injection, and **100% FR/NFR/UC traceability** ([BLACKBOX_TEST_CASES.md](../../testing-reports/BLACKBOX_TEST_CASES.md), [TRACEABILITY_MATRIX.md](../../testing-reports/TRACEABILITY_MATRIX.md)) |
| **3** | **GUI Testing (Responsive & Accessibility)** | [03_GUI_TESTING.md](./03_GUI_TESTING.md) | **Done (`TEST-10`, `TEST-09`)** | • **41/41** Playwright tests passed (`results.json`)<br>• **18** full-page screenshots (`1440×900`, `768×1024`, `375×812`)<br>• **30/30** WCAG 2.2 AA `@axe-core/playwright` scans: **0 violations** |
| **4** | **Mutation Testing** | [04_MUTATION_TESTING.md](./04_MUTATION_TESTING.md) | **Done (`TEST-06`, `TEST-09`)** | • **Backend (`Cosmic Ray` on `guardrails.py`):** **71.43%** mutation score (**70** killed, **28** survived out of **98** mutants)<br>• **Frontend (`StrykerJS` on `src/lib/api.ts`):** **67.76%** total / **70.39%** covered mutation score (`144` killed, `1` timeout, `61` survived, `8` no coverage, `70` ignored out of `284` mutants) |
| **5** | **Non-Functional Testing (Perf, Load & Security)** | [05_NON_FUNCTIONAL_TESTING.md](./05_NON_FUNCTIONAL_TESTING.md) | **Done (`TEST-06`, `TEST-09`, `TEST-11`)** | • **Lighthouse (`localhost:4173`):** Perf **88**, A11y **100**, Best Practices **96**, SEO **92**, LCP **2.5 s** (`~2.45 s`), CLS **0.058**<br>• **Locust (`TEST-11`):** **726** reqs (`25` users, `1 min`), **0%** fail, **12.24 req/s**, **p95=19 ms**, **p99=31 ms**<br>• **Security:** Bandit SAST (`0` medium/high), `pip-audit` (`0` vulns), OWASP ZAP (`0 FAIL`, `9 WARN`, `59 PASS`), `dist/` (`0` secrets), `npm audit` (0 high/critical; 7 tracked) |

---

## 2. Mocking & Free-Tier Testing Strategy

Automated suites isolate paid/rate-limited third-party APIs (`Gemini`, `Groq`, `Google/GitHub OAuth`, `ArXiv`, `PubMed`) using deterministic mocks so CI and local test runs stay fast, reproducible, and free of API quota exhaustion:

- **Backend (`pytest`):** `genai.Client` is patched with deterministic fixtures (`"mock-gemini-key"`), [conftest.py](../../../backend/tests/conftest.py) clears `GROQ_API_KEY` and overrides Redis rate limiters for unit tests, and GitHub Actions CI spins up disposable `pgvector/pg16` and `redis:7-alpine` containers.
- **Frontend Unit (`Vitest`):** HTTP requests use `vi.stubGlobal("fetch", ...)` and WebSockets are stubbed per test.
- **Browser E2E / GUI (`Playwright`):** [helpers.ts](../../../frontend/e2e/helpers.ts) intercepts `/api/v1/**` via `page.route()` and stubs WebSocket connections, enabling deterministic testing of `401`, `422`, `429`, and `500` responses.

---

## 3. Master QA Report Index & Raw Artifacts (`docs/testing-reports/`)
- **Master QA Index & Formal Specs:** [testing-reports/README.md](../../testing-reports/README.md), [BLACKBOX_TEST_CASES.md](../../testing-reports/BLACKBOX_TEST_CASES.md), [TRACEABILITY_MATRIX.md](../../testing-reports/TRACEABILITY_MATRIX.md)
- **Backend:** [backend/baseline_coverage.txt](../../testing-reports/backend/baseline_coverage.txt), [backend/mutation_report.txt](../../testing-reports/backend/mutation_report.txt), [backend/bandit_report.txt](../../testing-reports/backend/bandit_report.txt), [backend/pip_audit_report.txt](../../testing-reports/backend/pip_audit_report.txt)
- **Frontend:** [frontend/baseline_coverage.txt](../../testing-reports/frontend/baseline_coverage.txt), [frontend/final_coverage.txt](../../testing-reports/frontend/final_coverage.txt), [frontend/npm_audit.txt](../../testing-reports/frontend/npm_audit.txt), [frontend/bundle_security_check.txt](../../testing-reports/frontend/bundle_security_check.txt), [frontend/lighthouse_report.html](../../testing-reports/frontend/lighthouse_report.html), [frontend/stryker_mutation.html](../../testing-reports/frontend/stryker_mutation.html)
- **Non-Functional (Load & ZAP):** [non-functional/locust_report.html](../../testing-reports/non-functional/locust_report.html), [non-functional/locust_stats.csv](../../testing-reports/non-functional/locust_stats.csv), [non-functional/zap_baseline_report.html](../../testing-reports/non-functional/zap_baseline_report.html)
- **E2E / GUI / A11y:** [e2e/results.json](../../testing-reports/e2e/results.json), 18 viewport screenshots (`e2e/*.png`), and 30 Axe JSON reports (`e2e/accessibility/*.json`)
