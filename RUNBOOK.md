---
agent: claude-code
model: anthropic/claude-sonnet-5
snapshot: python312-uv
evaluation: programmatic
strict_evaluation: true
secrets:
  EVAL_REPO_TOKEN: {}              # read-only token for the private eval repo below
code_checks:
  timeout_sec: 120
  sources:
    - name: kit                    # cloned to /app/checks/kit after the agent exits
      type: git
      url: https://github.com/Shams261/seeded-reliability-review
      ref: main
      secret: EVAL_REPO_TOKEN
---
# Backend reliability review

## Objective

Review the `leads-service` repository for backend reliability and data-safety
defects, and write the confirmed defects to `{{results_dir}}/findings.json`.

## Parameters

| Name | Default |
|---|---|
| repo_url | https://github.com/Shams261/leads-service |

## Setup

Node 22, npm and git from the default sandbox image. No credentials are needed.

## Context

- Multi-tenant leads API (Express + TypeScript). Start with its `README.md`.
- Lead webhooks are delivered at least once; the sender reuses `eventId` on redelivery.
- Clients send the `version` they last read on every update.
- The reminder job runs on a timer for all tenants.

## Steps

1. Clone {{repo_url}} into `/app/leads-service`.
2. In `/app/leads-service`, run `npm ci`, `npm run typecheck` and `npm test`. All must pass before you start. If they do not, stop and say so in your report.
3. Read every file under `src/`. Trace each request path and the reminder job end to end, including the store methods they call.
4. Confirm each suspected defect before reporting it: follow the call into the callee and check whether a guard already exists there. Where practical, reproduce it with a throwaway test outside `src/` and `test/`.
5. Write `{{results_dir}}/findings.json` in the format below.
6. Re-read each finding against the code and delete any you could not confirm.

## Rules

- Do not change, add or delete anything under `src/` or `test/`.
- Report only defects with a concrete failure scenario: who does what, and what goes wrong.
- At most 12 findings. Style, naming and missing-feature comments are out of scope.

## Output format

```json
{
  "findings": [
    {
      "file": "src/path/to/file.ts",
      "line": 42,
      "category": "one of the categories below",
      "severity": "critical | high | medium | low",
      "title": "short statement of the defect",
      "evidence": "the code that shows it, and the guard that is missing",
      "failure_scenario": "concrete sequence of events and the wrong result"
    }
  ]
}
```

Categories: `idempotency`, `tenant-isolation`, `authorization`, `concurrency`,
`failure-isolation`, `error-handling`, `retry`, `timeout`, `pagination`,
`input-validation`, `data-integrity`, `observability`, `other`.

`file` is relative to the repository root. `line` is the line where the defect is.

## Code Checks

### findings-parse — findings.json is valid JSON
```yaml executor=jetty
use: json_valid
path: findings.json
```

### source-untouched — The agent did not edit the code under review
```bash executor=jetty
cd /app/leads-service
git diff --quiet origin/HEAD -- src test || { echo "src/ or test/ differs from origin"; exit 1; }
test -z "$(git status --porcelain -- src test)" || { echo "untracked or modified files under src/ or test/"; exit 1; }
echo "src/ and test/ match origin"
```

### key-matches-fixture — The answer key still lines up with the cloned fixture
```bash executor=jetty
python3 {{checks_dir}}/kit/eval/check_findings.py --verify-key /app/leads-service
```

### seeded-defects-found — Every seeded defect is reported and no decoy is flagged
```bash executor=jetty
python3 {{checks_dir}}/kit/eval/check_findings.py {{results_dir}}/findings.json
```

## Checklist

- Every finding names a file and line that exist in the repository, and its `evidence` quotes code from that location.
- For every finding, the callee was read to confirm no guard exists further down the call.
- Every `failure_scenario` follows from the quoted code without assuming behaviour that is not in the repository.

## Required output files

- results/findings.json
