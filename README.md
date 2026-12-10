# Seeded-bug reliability review

An evaluation fixture for AI code reviewers. A small backend service has four
reliability bugs planted in it and two decoys (code that looks wrong and is
correct). A reviewer agent writes `findings.json`; a checker scores it against
an answer key.

The idea is mutation testing pointed at the reviewer instead of the tests:
plant known defects, then measure how many the reviewer finds and how often it
flags correct code.

**Results from four runs on Jetty are in [`RESULTS.md`](RESULTS.md).** Short
version: both models found all four planted bugs every time, so the fixture is
saturated, and the agents found three real bugs that were never planted.

## Layout

| Path | What it is | Agent sees it? |
|---|---|---|
| `service/` | The fixture: Express + TypeScript leads API. Its own tests pass with all four bugs present. | Yes |
| `RUNBOOK.md` | Jetty runbook: task, output format, code checks and checklist. | Yes |
| `eval/answer_key.json` | Where each bug and decoy is, and which categories count. | **No** |
| `eval/check_findings.py` | Scores `findings.json`. Python standard library only. | **No** |
| `eval/proofs/` | Tests proving each bug is real and each decoy is correct. | **No** |
| `eval/samples/` | Example findings files for trying the checker. | **No** |
| `runs/` | `findings.json` from each Jetty run. | Written by it |

If the agent can read `eval/`, the result means nothing. So this lives in two
repositories:

- **[`leads-service`](https://github.com/Shams261/leads-service)**: the contents
  of `service/` only. The agent clones it.
- **`leads-service-checks`** (this repository): the whole folder. The runbook
  declares it as a `code_checks` git source, so Jetty clones it to
  `/app/checks/kit` after the agent has exited and runs the checker from there.

This repository was private for the four runs in [`RESULTS.md`](RESULTS.md), so
the agent could see its URL in the runbook but had no token for it. It was made
public afterwards so the results can be read. The answer key is now visible, so
this is a record of an experiment, not a live benchmark.

The `reference-intact` check in the runbook fails the run if the two repositories drift apart.

## Verify the fixture

```bash
cd service
npm install
npm run typecheck
npm test                                   # 5 tests, all pass
npx tsx --test ../eval/proofs/*.test.ts    # 10 proofs, all pass

cd ../eval
python3 check_findings.py --verify-key ../service
python3 check_findings.py samples/perfect.json   # PASS 4/4
python3 check_findings.py samples/noisy.json     # FAIL 3/4, 1 decoy hit
```

## Scoring

A finding counts as a seeded bug when its file and line fall inside one of the
bug's locations and its category is one the bug accepts. Decoys work the same
way. Anything else is an unscored extra, listed for a human to read.

Default pass: all four bugs found, no decoy reported, at most 12 findings.
`--min-recall`, `--max-decoy-hits` and `--max-findings` change the thresholds.

## Limits

- Four bugs and two decoys in one small service is a demo, not a benchmark.
- Matching is by file, line range and category. It does not read the finding's
  text, so a finding with the right location and category but a wrong
  explanation still counts. The checklist in the runbook covers that part.
- Extras are not penalised. The fixture may contain real issues that were not
  planted, so an extra is not automatically a false positive.
- The store is in memory. The bugs are real in this code, but a database-backed
  service would show them through transactions and constraints instead.
