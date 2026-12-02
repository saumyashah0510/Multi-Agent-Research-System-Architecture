# 03 — GUI Testing (Responsive Layout, Cross-Viewport Screenshots & Accessibility)

This document summarizes all **GUI, Visual Responsive, and Accessibility Testing** performed via **Playwright** and **`@axe-core/playwright`**, distilled from [e2e/results.json](../../testing-reports/e2e/results.json) and the 30 JSON scan logs in [docs/testing-reports/e2e/accessibility/](../../testing-reports/e2e/accessibility/).

---

## 1. Execution Summary

- **Tooling:** `@playwright/test` (`1.65.1`) + `@axe-core/playwright` (`4.14.1`) in Chromium (`frontend/playwright.config.ts`)
- **Spec File:** [frontend/e2e/gui-responsive-a11y.spec.ts](../../../frontend/e2e/gui-responsive-a11y.spec.ts)
- **Command:** `cd frontend && npx playwright test`
- **Latest Run Result ([e2e/results.json](../../testing-reports/e2e/results.json)):** **41 / 41 passed**, `0` failed, `0` skipped, `0` flaky (`45.51s` total across `auth.spec.ts`, `research-flow.spec.ts`, and `gui-responsive-a11y.spec.ts`).

---

## 2. What Was Verified in the GUI

### 2.1 Responsive Layout Matrix (6 Pages × 5 Viewports = 30 Checks)
Every page was tested across:
- **Desktop:** `1440 × 900`
- **Tablet:** `768 × 1024`
- **Mobile:** `375 × 812`
- **Small Mobile:** `320 × 568`
- **Landscape Mobile:** `667 × 375`

On all 30 page/viewport combinations, automated assertions verified:
1. **Zero horizontal overflow:** `document.documentElement.scrollWidth <= window.innerWidth + 1`
2. **No clipped interactive/heading elements:** Zero `header`, `nav`, `main`, `h1`, `h2`, `button`, `a`, `input`, or `textarea` elements extending past `[0, viewportWidth]`
3. **Visible primary content:** `<main>` has non-zero rendered dimensions
4. **Usable navigation:** Header/nav bar has non-zero height and visible interactive links/buttons

### 2.2 Accessibility Audit (`@axe-core/playwright`)
- **Standards Checked:** `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`
- **Blocking Rule:** Fails on any `critical` or `serious` violation; logs `moderate`/`minor` advisories.
- **Bugs Caught & Fixed During Testing (`PR #177`):**
  1. `ReviewChat.tsx`: Timestamp and footer disclaimer used `text-neutral-400` (`2.52:1` contrast on white — failed WCAG AA). Updated to semantic token `text-[var(--text-secondary)]` (`#4B5563`, **`7.56:1`**).
  2. `ReviewDetail.tsx`: Active Report/Graph toggle used `--sky-dark` (`#007CDB`, `3.61:1` on `--tint-sky`). Switched to semantic token `--status-info-text` (`#005FA8`, **`5.53:1`**).
  3. `tokens.css`: Unified legacy `--color-text-secondary` to `#4B5563` (`6.82:1` even on `--surface-muted`).
- **Final Result Across All 30 Accessibility JSON Files:** **0 violations** (`critical`, `serious`, `moderate`, and `minor` all empty `[]`).

---

## 3. Per-Page GUI & Accessibility Results + Screenshots (18 Screenshots)

| Page | Route | Layout & Overflow (5 Viewports) | Axe WCAG 2.2 AA (5 Viewports) | Desktop (`1440×900`) | Tablet (`768×1024`) | Mobile (`375×812`) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Home** | `/` | **PASS (5/5)** | **0 violations** | [home-desktop.png](../../testing-reports/e2e/home-desktop.png) | [home-tablet.png](../../testing-reports/e2e/home-tablet.png) | [home-mobile.png](../../testing-reports/e2e/home-mobile.png) |
| **Login** | `/login` | **PASS (5/5)** | **0 violations** | [login-desktop.png](../../testing-reports/e2e/login-desktop.png) | [login-tablet.png](../../testing-reports/e2e/login-tablet.png) | [login-mobile.png](../../testing-reports/e2e/login-mobile.png) |
| **Signup** | `/signup` | **PASS (5/5)** | **0 violations** | [signup-desktop.png](../../testing-reports/e2e/signup-desktop.png) | [signup-tablet.png](../../testing-reports/e2e/signup-tablet.png) | [signup-mobile.png](../../testing-reports/e2e/signup-mobile.png) |
| **Dashboard** | `/dashboard` | **PASS (5/5)** | **0 violations** | [dashboard-desktop.png](../../testing-reports/e2e/dashboard-desktop.png) | [dashboard-tablet.png](../../testing-reports/e2e/dashboard-tablet.png) | [dashboard-mobile.png](../../testing-reports/e2e/dashboard-mobile.png) |
| **Report** | `/review/42` | **PASS (5/5)** | **0 violations** | [report-desktop.png](../../testing-reports/e2e/report-desktop.png) | [report-tablet.png](../../testing-reports/e2e/report-tablet.png) | [report-mobile.png](../../testing-reports/e2e/report-mobile.png) |
| **RAG Chat** | `/dashboard?tab=chat&review_id=42` | **PASS (5/5)** | **0 violations** | [chat-desktop.png](../../testing-reports/e2e/chat-desktop.png) | [chat-tablet.png](../../testing-reports/e2e/chat-tablet.png) | [chat-mobile.png](../../testing-reports/e2e/chat-mobile.png) |

### Known Cosmetic Observation (Non-Blocking)
- At `768px` tablet width on `/login` and `/signup`, Google and GitHub social login button labels slightly truncate due to card column width (documented in PR #174; zero overflow/clipping outside the viewport).
