# 08. Mutation Testing

Mutation testing injects small synthetic faults (**mutants**, such as flipping comparison operators or boolean conditions) into source code and re-runs the test suite to verify whether tests fail (**kill** the mutant) or pass (**survive**).

$$\text{Mutation Score} = \frac{\text{Killed} + \text{Timeout}}{\text{Total Mutants} - \text{Ignored} - \text{Equivalent}} \times 100\%$$

---

## 1. Frontend Mutation Testing (`StrykerJS` + `Vitest`) — DONE (`TEST-09`)

- **Tooling:** `@stryker-mutator/core` (`10.1.1`) + `@stryker-mutator/vitest-runner` (`10.1.1`)
- **Configuration:** [frontend/stryker.config.json](../../frontend/stryker.config.json) + [frontend/vitest.stryker.config.ts](../../frontend/vitest.stryker.config.ts)
- **Target Module:** `frontend/src/lib/api.ts`
- **Test Suites Executed:** `frontend/tests/api.test.ts` and `frontend/tests/retry-api.test.ts` (`coverageAnalysis: "perTest"`, `ignoreStatic: true`, `excludedMutations: ["StringLiteral"]`)
- **Source HTML Report:** [frontend/stryker_mutation.html](testing-reports/frontend/stryker_mutation.html)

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

## 2. Backend Mutation Testing (`Cosmic Ray`) — DONE (`TEST-06`, PR #186)

- **Tooling:** `cosmic-ray` (native Windows mutation testing runner)
- **Configuration:** [cosmic-ray.toml](../../cosmic-ray.toml) (`timeout = 30`, `distributor = "local"`)
- **Target Module:** `backend/app/core/guardrails.py` (input sanitization, query length validation, prompt-injection & SSRF URL guardrails)
- **Test Suite Executed:** `python -m pytest backend/tests/test_guardrails.py -q`
- **Source Report:** [backend/mutation_report.txt](testing-reports/backend/mutation_report.txt)

| Metric | Count / Value | Meaning |
| :--- | :---: | :--- |
| **Total Mutants (Jobs)** | **98** | `100.00%` of jobs completed |
| **Killed Mutants** | **70** | `test_guardrails.py` failed as expected when the mutant was injected |
| **Survived Mutants** | **28** (`28.57%`) | Mutant executed without failing an assertion (e.g., numeric constant/loop-boundary replacements) |
| **Backend Mutation Score** | **71.43%** | `70 / 98` |
