# 09. Non-Functional Testing (Performance, Security & Usability)

This document summarizes **Non-Functional Testing** results covering **Frontend Performance & Usability (Google Lighthouse)**, **Frontend & Backend Security (`npm audit`, Bundle Scan, Bandit SAST, IDOR/SSRF)**, and the remaining **Load & Dependency Audit** tasks.

---

## 1. Frontend Performance & Usability (`Google Lighthouse`) — DONE (`TEST-09`)

- **Command:** `npm run build && npm run preview` (`http://localhost:4173/`) → `npx lighthouse http://localhost:4173 --output=html`
- **Source HTML Report:** [frontend/lighthouse_report.html](testing-reports/frontend/lighthouse_report.html)

### 1.1 Lighthouse Scores & Core Web Vitals

| Category / Metric | Measured Result | Target Threshold | Status |
| :--- | :---: | :---: | :---: |
| **Performance Score** | **88 / 100** | — | **PASS** |
| **Accessibility Score** | **100 / 100** | `>= 90` | **PASS** |
| **Best Practices Score** | **96 / 100** | — | **PASS** |
| **SEO Score** | **92 / 100** | — | **PASS** |
| **Largest Contentful Paint (LCP)** | **2.5 s** (`~2.45 s`) | `< 2.5 s` | **PASS** |
| **First Contentful Paint (FCP)** | **1.0 s** | `< 1.8 s` | **PASS** |
| **Total Blocking Time (TBT)** | **370 ms** | — | Good |
| **Cumulative Layout Shift (CLS)** | **0.058** | `< 0.1` | **PASS** |
| **Speed Index** | **1.7 s** | — | Good |

### 1.2 Performance Optimizations Verified (`PR #177`)
Initial pre-optimization LCP measured `3.23 s`–`20.9 s`. The following optimizations brought LCP under `2.5 s` without breaking any app/D3/auth logic:
- Removed `framer-motion` from landing critical-path components (`Button.tsx`, `Hero.tsx`, `FeatureCard.tsx`) in favor of CSS transitions.
- Lazy-loaded secondary routes (`Dashboard`, `ReviewDetail`, `Login`, `Signup`, `AuthCallback`) in `App.tsx` with a lightweight `RouteFallback`.
- Split heavy `d3-vendor`, `markdown-vendor`, and `react-vendor` chunks in `vite.config.ts`, excluding `d3-vendor` and `markdown-vendor` from `/` module preloads.
- Converted `home_1`–`home_5` assets to `.webp` (`6.47 MB` → `188 KB`) and compressed `Scholaris_logo.png` (`210 KB` → `11 KB`), adding `width`/`height`, `fetchPriority="high"` on the LCP image, async Google Fonts, and inlined critical CSS.

---

## 2. Security Testing

### 2.1 Frontend Dependency Audit ([frontend/npm_audit.txt](testing-reports/frontend/npm_audit.txt)) — DONE (`TEST-09`)
- **Remediation Run:** `npm audit fix` resolved **4 high** and **2 moderate** non-breaking vulnerabilities (`vite`, `react-router`, `react-router-dom`, `source-map-js`, `qs`).
- **7 Remaining Tracked Advisories (`0` High, `0` Critical, `3` Moderate, `4` Low):**
  - `katex` (`0.11.0–0.18.1`, via `remark-math` / `rehype-katex`): fix requires a breaking upgrade to `0.19.1` (tracked separately so math rendering is not destabilized before submission).
  - `minimatch` (`7.0.0–11.0.0`): transitive dev-only dependency via `@stryker-mutator/core` (never shipped in `frontend/dist/`).

### 2.2 Production Bundle Secret Scan ([frontend/bundle_security_check.txt](testing-reports/frontend/bundle_security_check.txt)) — DONE (`TEST-09`)
- **Scope:** Scanned all compiled `frontend/dist/assets/*.js`, `*.css`, and `index.html`.
- **Result:** **PASS** — `0` matches for API key prefixes (`AIza*`, `sk-*`, `ghp_*`, `gho_*`, `AKIA*`), private keys, embedded JWTs, or `client_secret`. Four benign keyword matches (`password` form field state, runtime `Bearer ${token}` header helper, login/signup JSON payloads) were reviewed and confirmed safe.
- **CSP Follow-Up Note:** `vite.config.ts` (`optimizeIndexHtml`) inlines `<style>` and `index.html` uses async font `onload`; if strict Content-Security-Policy headers are added later, hashes/nonces will be needed.

### 2.3 Backend Static Security (`Bandit` SAST), Dependency Audit (`pip-audit`) & Runtime Protections — DONE (`TEST-06`, PR #186)
- **Bandit SAST ([backend/bandit_report.txt](testing-reports/backend/bandit_report.txt)):** `bandit -r backend/app -ll` scanned **8,593 lines of code** (`0` files skipped, `2` `#nosec` exclusions) — **PASS (`0` High, `0` Medium, `15` Low)**; also enforced in [.pre-commit-config.yaml](../../.pre-commit-config.yaml) and [.github/workflows/ci.yml](../../.github/workflows/ci.yml).
- **Python Dependency Audit ([backend/pip_audit_report.txt](testing-reports/backend/pip_audit_report.txt)):** `pip-audit` on `backend/requirements.txt` — **PASS (`No known vulnerabilities found`)**.
- **Application Security Controls Verified by Tests:**
  - **IDOR Prevention (`test_reviews_user.py`):** Cross-user access returns `403 Forbidden`.
  - **SSRF & Prompt Injection (`test_guardrails.py`):** Blocks 10 private/metadata/non-HTTPS SSRF targets and `<script>` / prompt-injection inputs (`HTTP 400`).
  - **Rate Limiting (`unit/test_rate_limit.py`):** Redis sliding-window middleware verified.

---

## 3. Backend Load Testing (`Locust` — `TEST-11`, PR #181)

- **Script:** `docs/Submission Docs/testing-reports/non-functional/locustfile.py` (uses `LOAD_TEST_EMAIL` / `LOAD_TEST_PASSWORD` env vars, shares one login JWT across virtual users, `wait_time = between(1, 3)`).
- **Load Profile & Isolation:** `25` concurrent virtual users, ramp `5/s`, `1 minute` duration against `http://127.0.0.1:8000` with local Docker Postgres (`pgvector`) + Redis and `GEMINI`, `GROQ`, and `LANGCHAIN` keys blanked (**0 live AI tokens used**).
- **Source Artifacts:** `docs/Submission Docs/testing-reports/non-functional/locust_stats.csv`, `docs/Submission Docs/testing-reports/non-functional/locust_report.html` (added in PR #181).

| Endpoint | Requests | Failures | Median | Avg | p95 | p99 | Max | Req/s |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/health` | 356 | 0 | 12 ms | 12.2 ms | 18 ms | 30 ms | 49 ms | 6.00 |
| `GET /api/v1/reviews` | 251 | 0 | 13 ms | 14.1 ms | 18 ms | 46 ms | 65 ms | 4.23 |
| `GET /api/v1/auth/me` | 119 | 0 | 12 ms | 13.1 ms | 22 ms | 43 ms | 45 ms | 2.01 |
| **Aggregated** | **726** | **0 (0.0%)** | **12 ms** | **13.0 ms** | **19 ms** | **31 ms** | **65 ms** | **12.24** |

> *Environment Note:* Measured against local Docker Postgres/Redis to benchmark FastAPI + ORM/Redis throughput safely without straining free-tier NeonDB/Upstash quotas.

---

## 4. Dynamic Security Scan (`OWASP ZAP Baseline` — `TEST-11`, PR #181)

- **Target:** `http://host.docker.internal:8000/docs` via `ghcr.io/zaproxy/zaproxy:stable zap-baseline.py`
- **Source Artifact:** `docs/Submission Docs/testing-reports/non-functional/zap_baseline_report.html` (added in PR #181).
- **Summary:** **`0 FAIL`**, **`9 WARN`** (`0 High`, `3 Medium`, `6 Low`), **`59 PASS`**, `2 Informational`.
  - **Medium (`3`):** Missing `Content-Security-Policy` header, missing Anti-clickjacking header (`X-Frame-Options` / `frame-ancestors`), and missing Subresource Integrity (`SRI`) on Swagger CDN assets.
  - **Low (`6`):** Cross-domain JS inclusion (Swagger CDN), missing `COEP`, `COOP`, `CORP`, `Permissions-Policy`, and `X-Content-Type-Options` headers.
  - **Key Takeaway:** **Zero SQL injection, XSS, SSRF, or authentication-bypass vulnerabilities** detected; all 9 warnings are standard FastAPI/Swagger response-header hardening items.

---

> **All Non-Functional Testing Tasks (`TEST-06`, `TEST-09`, `TEST-11`) Are Complete.**
