# Master QA Summary & Testing Report Index (IT314 Submission)

This directory is the central Quality Assurance (QA) artifact hub for the **Multi-Agent Research System (Scholaris)**, consolidating formal test specifications, automated execution reports, coverage logs, mutation scores, GUI screenshots, accessibility audits, load benchmarks, and security scans across all **5 IT314 Testing Categories**.

---

## 1. Executive QA Summary (All 5 IT314 Testing Categories)

| # | IT314 Testing Category | Key Metrics & Verified Results | Formal / Summary Docs | Status |
| :---: | :--- | :--- | :--- | :---: |
| **1** | **Unit, White-Box & Code Coverage** | • **Backend (`pytest`):** **466 passed, 0 failed** across 35 test files; **78%** statement+branch coverage (`4,694` stmts, `1,752` branches; up from `72%` baseline)<br>• **Frontend (`Vitest`):** **15/15** test files (**122/122** tests) passed; **65.19%** Stmts, **54.44%** Branches, **66.86%** Funcs, **67.32%** Lines | [05_Unit_and_Whitebox_Testing.md](../05_Unit_and_Whitebox_Testing.md) | **PASS** |
| **2** | **System Testing (Black-Box & Acceptance)** | • **Black-Box (`BB-01`–`BB-18`, `STT-01`–`STT-10`):** Equivalence Partitioning, Boundary Value Analysis, State Transitions, IDOR (`403`), SSRF (`10` targets), Prompt Injection (`400`), Graph Cap (`413`)<br>• **Playwright Acceptance:** **11/11** E2E journey & error tests passed (`auth.spec.ts`, `research-flow.spec.ts`)<br>• **Traceability:** **100%** (`15/15` FR, `8/8` NFR, `8/8` UC) mapped | [BLACKBOX_TEST_CASES.md](./BLACKBOX_TEST_CASES.md), [TRACEABILITY_MATRIX.md](./TRACEABILITY_MATRIX.md), [06_System_Testing.md](../06_System_Testing.md) | **PASS** |
| **3** | **GUI Testing (Responsive & Accessibility)** | • **Playwright Suite:** **41/41** tests passed (`0` failed, `0` skipped)<br>• **Responsive Matrix:** **30/30** page/viewport checks (`0` horizontal overflow) + **18** screenshots (`1440×900`, `768×1024`, `375×812`)<br>• **WCAG 2.2 AA (`@axe-core/playwright`):** **30/30** scans with **0 violations** | [07_GUI_Testing.md](../07_GUI_Testing.md) | **PASS** |
| **4** | **Mutation Testing** | • **Backend (`Cosmic Ray` on `guardrails.py`):** **71.43%** mutation score (**70** killed, **28** survived out of **98** mutants)<br>• **Frontend (`StrykerJS` on `src/lib/api.ts`):** **67.76%** total / **70.39%** covered mutation score (**144** killed, **1** timeout, **61** survived, **8** no coverage, **70** ignored out of **284** mutants) | [08_Mutation_Testing.md](../08_Mutation_Testing.md) | **PASS** |
| **5** | **Non-Functional Testing (Perf, Load & Security)** | • **Lighthouse (`localhost:4173`):** Perf **88**, A11y **100**, Best Practices **96**, SEO **92**, LCP **2.5 s** (`~2.45 s`), CLS **0.058**<br>• **Locust (`25` users, `1 min`):** **726** reqs, **0%** fail, **12.24 req/s**, **p95 = 19 ms**, **p99 = 31 ms**<br>• **Security:** Bandit (`0` High/Med), `pip-audit` (`0` vulns), OWASP ZAP (`0 FAIL`, `9 WARN`, `59 PASS`), `dist/` (`0` secrets), `npm audit` (`0` High/Crit; `7` tracked) | [09_Non_Functional_Testing.md](../09_Non_Functional_Testing.md) | **PASS** |

---

## 2. Raw Artifacts & Reports Directory Index

### 2.1 Formal QA Specifications
- [BLACKBOX_TEST_CASES.md](./BLACKBOX_TEST_CASES.md) — Equivalence Partitioning, Boundary Value Analysis, State Transition Testing, and Non-Functional Thresholds.
- [TRACEABILITY_MATRIX.md](./TRACEABILITY_MATRIX.md) — End-to-end mapping of `FR-01`–`FR-15`, `NFR-01`–`NFR-08`, and `UC-01`–`UC-08` to automated tests and tools.
- [Submission Docs Index](../00_Submission_Index.md) — Narrative IT314 submission reports (`05` through `09`).

### 2.2 Backend Reports (`docs/Submission Docs/testing-reports/backend/`)
- [baseline_coverage.txt](./backend/baseline_coverage.txt) — `pytest-cov` statement & branch baseline coverage (`72%`); post-`TEST-05` module-by-module breakdown (`78%`, `466 passed`) is documented in [05_Unit_and_Whitebox_Testing.md](../05_Unit_and_Whitebox_Testing.md) *(local `htmlcov/` is gitignored)*.
- [mutation_report.txt](./backend/mutation_report.txt) — `Cosmic Ray` mutation test output on `backend/app/core/guardrails.py` (`71.43%` killed).
- [bandit_report.txt](./backend/bandit_report.txt) — Bandit SAST scan (`bandit -r backend/app -ll`: `0` High, `0` Medium, `15` Low across `8,593` LOC).
- [pip_audit_report.txt](./backend/pip_audit_report.txt) — Python dependency vulnerability audit (`No known vulnerabilities found`).

### 2.3 Frontend Reports (`docs/Submission Docs/testing-reports/frontend/`)
- [baseline_coverage.txt](./frontend/baseline_coverage.txt) — Initial `TEST-07` Vitest V8 coverage (`8` files, `88` tests, `28.94%` Stmts).
- [final_coverage.txt](./frontend/final_coverage.txt) — `TEST-09` Vitest V8 coverage (`15` files, `122` tests, `65.19%` Stmts / `67.32%` Lines) *(local `frontend/coverage/` HTML report is gitignored)*.
- [lighthouse_report.html](./frontend/lighthouse_report.html) — Google Lighthouse audit on production preview (`Perf 88`, `A11y 100`, `Best Practices 96`, `SEO 92`, `LCP ~2.45 s`).
- [stryker_mutation.html](./frontend/stryker_mutation.html) — StrykerJS interactive mutation report on `frontend/src/lib/api.ts` (`67.76%` total / `70.39%` covered).
- [npm_audit.txt](./frontend/npm_audit.txt) — `npm audit` output (`0` High, `0` Critical, `3` Moderate, `4` Low).
- [bundle_security_check.txt](./frontend/bundle_security_check.txt) — Production `frontend/dist/` secret & credential scan (`PASS`, `0` secrets).

### 2.4 E2E, Responsive GUI & Accessibility (`docs/Submission Docs/testing-reports/e2e/`)
- [results.json](./e2e/results.json) — Playwright JSON execution report (`41/41` passed across `auth.spec.ts`, `research-flow.spec.ts`, `gui-responsive-a11y.spec.ts`).
- **18 Viewport Screenshots (`docs/Submission Docs/testing-reports/e2e/*.png`):** Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`375×812`) captures for Home (`/`), Login (`/login`), Signup (`/signup`), Dashboard (`/dashboard`), Report (`/review/42`), and RAG Chat (`/dashboard?tab=chat&review_id=42`).
- **30 Accessibility JSON Scans (`docs/Submission Docs/testing-reports/e2e/accessibility/*.json`):** `@axe-core/playwright` WCAG 2.2 AA scans across all 6 pages × 5 viewports (`0` violations).

### 2.5 Non-Functional Load & DAST (`docs/Submission Docs/testing-reports/non-functional/`)
- [locustfile.py](./non-functional/locustfile.py), [locust_report.html](./non-functional/locust_report.html) & [locust_stats.csv](./non-functional/locust_stats.csv) — Locust load test (`25` users, `1 min`, `726` requests, `0%` failures, `p95 = 19 ms`, `p99 = 31 ms`).
- [zap_baseline_report.html](./non-functional/zap_baseline_report.html) — OWASP ZAP baseline DAST scan against FastAPI `/docs` (`0 FAIL`, `9 WARN`, `59 PASS`).

---

## 3. Mocking & Free-Tier Testing Strategy

To keep CI and local test suites deterministic, fast, and free of third-party API quota exhaustion (`Gemini`, `Groq`, `Google/GitHub OAuth`, `ArXiv`, `PubMed`), automated tests isolate external dependencies:

- **Backend Unit & Integration (`pytest`):** LLM calls (`genai.Client`, Groq fallback) are patched with `unittest.mock.patch` / `monkeypatch` using deterministic fixtures; `backend/tests/conftest.py` clears `GROQ_API_KEY` and overrides Redis rate limiters for non-rate-limit tests. GitHub Actions CI provisions disposable `pgvector/pg16` and `redis:7-alpine` containers.
- **Frontend Unit (`Vitest`):** HTTP calls use `vi.stubGlobal("fetch", ...)` and WebSockets are stubbed per test to verify `200`, `401`, `409`, `422`, `429`, `500`, and transport errors deterministically.
- **Browser E2E & GUI (`Playwright`):** `frontend/e2e/helpers.ts` intercepts `/api/v1/**` via `page.route()` and stubs WebSockets so user journeys, error banners, responsive layouts, and Axe accessibility scans run deterministically without hitting live LLM quotas.
- **Load & DAST (`Locust` & `OWASP ZAP`):** Executed against local FastAPI + Docker Postgres (`pgvector`) + Redis with AI keys blanked (`0` live AI tokens consumed), protecting free-tier NeonDB and Upstash quotas.
- **Live Integration Verification:** End-to-end live integration (Neon PostgreSQL, Upstash Redis, AWS S3, OAuth, ArXiv/PubMed/Crossref, and Gemini/Groq) is verified via a manual end-to-end smoke run on the deployed stack.

---

## 4. Technical Debt & Security Tracking Notes (`PR #177` / `TEST-09`)

1. **7 Tracked `npm audit` Advisories (`4` Low, `3` Moderate — `0` High/Critical):**
   - **`katex` (`0.11.0–0.18.1`, via `remark-math` / `rehype-katex`):** Prototype pollution advisory (`GHSA-238p-pmpm-9mq7`); remediation requires a breaking upgrade to `katex@0.19.1` (`npm audit fix --force`). Tracked separately to avoid destabilizing LaTeX math rendering in `ChatMarkdown.tsx` before submission.
   - **`minimatch` (`7.0.0–11.0.0`, moderate, via `@stryker-mutator/core`):** ReDoS advisory (`GHSA-g3hv-75wg-m249`) with no upstream fix available; strictly a **dev-only** dependency used for mutation testing and never bundled into `frontend/dist/`.
   - *(Note: `npm audit fix` already resolved 4 high and 2 moderate non-breaking advisories in `vite`, `react-router`, `react-router-dom`, `source-map-js`, and `qs`.)*
2. **Content-Security-Policy (CSP) Follow-Up Note:**
   - As part of the Lighthouse LCP optimizations in `PR #177`, `vite.config.ts` (`optimizeIndexHtml`) inlines critical `<style>` blocks and `frontend/index.html` loads Google Fonts asynchronously via an inline `onload` handler. If strict `Content-Security-Policy` headers are enforced in production, cryptographic hashes or nonces will be required for those inline style/script directives.
