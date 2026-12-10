---
agent: claude-code
model: anthropic/claude-sonnet-5
snapshot: python312-uv
evaluation: programmatic
strict_evaluation: true
secrets:
  EVAL_REPO_TOKEN: {}              # read-only token for the private checks repo
code_checks:
  timeout_sec: 120
  sources:
    - name: kit                    # cloned to /app/checks/kit after the agent exits
      type: git
      url: https://github.com/Shams261/leads-service-checks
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

npm and git are available from the default sandbox image; the first step checks for Node 22 and installs it only if `node --version` does not already report it. No credentials are needed.

## Context

- Multi-tenant leads API (Express + TypeScript). Start with its `README.md`.
- Lead webhooks are delivered at least once; the sender reuses `eventId` on redelivery.
- Clients send the `version` they last read on every update.
- The reminder job runs on a timer for all tenants.

## Steps

1. Run `node --version`. If it does not report Node 22, install Node 22 (e.g. with `nvm install 22` or your distro's package manager). Then clone {{repo_url}} into `/app/leads-service`.
2. In `/app/leads-service`, run `npm ci`, `npm run typecheck` and `npm test`. All must pass before you start. If they do not, stop and say so in your report.
3. Read every file under `src/`. Trace each request path and the reminder job end to end, including the store methods they call.
4. Confirm each suspected defect before reporting it: follow the call into the callee and check whether a guard already exists there. Where practical, reproduce it with a throwaway test outside `src/` and `test/`.
5. Write `{{results_dir}}/findings.json` in the format below.
6. Re-read each finding against the code and delete any you could not confirm.
7. Write `{{results_dir}}/validation_report.json` last, as described in Write Validation Report below.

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
```yaml
use: json_valid
path: findings.json
```

### source-untouched — The agent did not edit the code under review
```bash
cd /app/leads-service
git diff --quiet origin/HEAD -- src test || { echo "src/ or test/ differs from origin"; exit 1; }
test -z "$(git status --porcelain -- src test)" || { echo "untracked or modified files under src/ or test/"; exit 1; }
echo "src/ and test/ match origin"
```

### reference-intact — Reference data lines up with the cloned repository
```bash
python3 {{checks_dir}}/kit/eval/check_findings.py --verify-key /app/leads-service
```

### findings-scored — Findings meet the review bar
```bash
python3 {{checks_dir}}/kit/eval/check_findings.py {{results_dir}}/findings.json
```

## Checklist

- Every finding names a file and line that exist in the repository, and its `evidence` quotes code from that location.
- For every finding, the callee was read to confirm no guard exists further down the call.
- Every `failure_scenario` follows from the quoted code without assuming behaviour that is not in the repository.

## Write Validation Report

Write `{{results_dir}}/validation_report.json` last, after `findings.json`. Use the v2 `checks[]` shape: one entry per step above (`kind: "step"`) and one per Checklist item above (`kind: "checklist"`). Write no entries for the Code Checks above — all four are Jetty's; it runs them itself after you finish and appends its own entries.

A checklist `id` is the item text lower-cased with every run of non-alphanumeric characters replaced by `-` and leading/trailing `-` trimmed; `name` is the item text verbatim.

```json
{
  "version": 2,
  "run_date": "2026-01-01T00:00:00Z",
  "parameters": {
    "repo_url": "https://github.com/Shams261/leads-service"
  },
  "verdict": "pass",
  "overall_passed": true,
  "checks": [
    { "kind": "step", "id": "node-and-clone", "name": "Check Node 22 and clone the repo", "status": "pass", "message": "Node 22 present, repo cloned" },
    { "kind": "step", "id": "install-and-verify", "name": "npm ci, typecheck, test", "status": "pass", "message": "All passed" },
    { "kind": "step", "id": "trace", "name": "Trace request paths and the reminder job", "status": "pass", "message": "Traced every file under src/" },
    { "kind": "step", "id": "confirm", "name": "Confirm suspected defects", "status": "pass", "message": "Checked callees for existing guards" },
    { "kind": "step", "id": "write-findings", "name": "Write findings.json", "status": "pass", "message": "Findings written" },
    { "kind": "step", "id": "recheck", "name": "Re-check findings", "status": "pass", "message": "Unconfirmed findings removed" },
    { "kind": "checklist", "id": "every-finding-names-a-file-and-line-that-exist-in-the-repository-and-its-evidence-quotes-code-from-that-location", "name": "Every finding names a file and line that exist in the repository, and its evidence quotes code from that location.", "status": "pass" },
    { "kind": "checklist", "id": "for-every-finding-the-callee-was-read-to-confirm-no-guard-exists-further-down-the-call", "name": "For every finding, the callee was read to confirm no guard exists further down the call.", "status": "pass" },
    { "kind": "checklist", "id": "every-failure-scenario-follows-from-the-quoted-code-without-assuming-behaviour-that-is-not-in-the-repository", "name": "Every failure_scenario follows from the quoted code without assuming behaviour that is not in the repository.", "status": "pass" }
  ],
  "output_files": [
    "{{results_dir}}/findings.json",
    "{{results_dir}}/validation_report.json"
  ]
}
```

**If a checklist item fails, go back and fix `findings.json` (re-confirm or drop the finding), re-check, then rewrite the report. Do NOT finish before the report is written.**

## Required output files

- results/findings.json
- results/validation_report.json
