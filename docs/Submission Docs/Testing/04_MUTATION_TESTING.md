# 04 — Mutation Testing

Mutation testing injects small synthetic faults (**mutants**, such as flipping comparison operators or boolean conditions) into source code and re-runs the test suite to verify whether tests fail (**kill** the mutant) or pass (**survive**).

$$\text{Mutation Score} = \frac{\text{Killed} + \text{Timeout}}{\text{Total Mutants} - \text{Ignored} - \text{Equivalent}} \times 100\%$$

---

## 1. Frontend Mutation Testing (`StrykerJS` + `Vitest`) — DONE (`TEST-09`)

- **Tooling:** `@stryker-mutator/core` (`10.1.1`) + `@stryker-mutator/vitest-runner` (`10.1.1`)
- **Configuration:** [frontend/stryker.config.json](../../../frontend/stryker.config.json) + [frontend/vitest.stryker.config.ts](../../../frontend/vitest.stryker.config.ts)
- **Target Module:** `frontend/src/lib/api.ts`
- **Test Suites Executed:** `frontend/tests/api.test.ts` and `frontend/tests/retry-api.test.ts` (`coverageAnalysis: "perTest"`, `ignoreStatic: true`, `excludedMutations: ["StringLiteral"]`)
- **Source HTML Report:** [frontend/stryker_mutation.html](../../testing-reports/frontend/stryker_mutation.html)

### 1.1 Overall Mutation Results

| Metric | Count | Meaning |
| :--- | :---: | :--- |
| **Killed** | **144** | Test suite failed as expected when the mutant was injected |
| **Timeout** | **1** | Mutant caused an infinite loop/hang and was caught by Stryker timeout (counted as detected) |
| **Survived** | **61** | Mutant was executed by tests, but assertions did not fail |
| **No Coverage** | **8** | Mutant was in lines not reached by `api.test.ts` / `retry-api.test.ts` |
| **Ignored** | **70** | Excluded `StringLiteral` mutations |
| **Total Mutants Generated** | **284** | **214** non-ignored / **206** covered |

- **Total Mutation Score:** **`67.76%`** (`145 / 214`)
- **Covered Mutation Score:** **`70.39%`** (`145 / 206`)

### 1.2 Mutator Breakdown (`src/lib/api.ts`)
- **Strong kills:** `BooleanLiteral` (`13` killed, `0` survived), `CallExpression` (`4` killed, `0` survived), `ConditionalExpression` (`36` killed, `17` survived, `1` no coverage), `UpdateOperator` (`1` timeout).
- **Main surviving areas (improvement candidates):** Edge `ConditionalExpression` fallback branches (`17`), `LogicalOperator` (`6` survived vs `3` killed), `EqualityOperator` (`4` survived vs `3` killed), `ArrowFunction` (`4` survived), and `ArrayDeclaration` (`2` survived).

---

## 2. Backend Mutation Testing (`cosmic-ray` / `mutmut`) — PENDING (`TEST-06` / `#163`)

- **Planned Target:** `backend/app/core/guardrails.py` (pure synchronous input sanitization, query validation, prompt-injection & SSRF URL checks) using `backend/tests/test_guardrails.py`.
- **Tool:** `cosmic-ray` (native Windows) or `mutmut` (WSL/Linux/macOS).
- **Expected Artifacts (`TEST-06`):** `cosmic-ray.toml` and `docs/testing-reports/backend/mutation_report.txt` (to be summarized here once PR for `#163` merges).
