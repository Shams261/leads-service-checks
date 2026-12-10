# Results: four runs on Jetty, 10 December 2026

Same runbook (`RUNBOOK.md`), same sandbox (`python312-uv`), same agent
(`claude-code`). Only the model changed. Findings for each run are in `runs/<run id>/findings.json`.

## Headline

Every run found all four planted bugs and reported neither decoy. The fixture is
saturated: it does not separate these two models. The useful signal came from
what the agents found that was not planted.

## Runs

| Run | Model | Planted bugs | Decoy hits | Findings | Runtime | Tokens | Cost |
|---|---|---|---|---|---|---|---|
| `490e92db` | anthropic/claude-sonnet-5 | 4/4 | 0 | 5 | 5m 29s | 24.9k | $1.22 est. |
| `722068ce` | anthropic/claude-sonnet-5 | 4/4 | 0 | 6 | 4m 29s | 20.9k | $1.05 est. |
| `170432a8` | z-ai/glm-5.3-flash | 4/4 | 0 | 7 | 1m 56s | 59.7k | not recorded |
| `90706d48` | z-ai/glm-5.3-flash | 4/4 | 0 | 9 | 6m 46s | 76.5k | not recorded |

Runtime, tokens and cost are as shown on each Jetty run page. All four runs
passed all four Jetty checks and the three checklist items under strict evaluation.

## What held across runs

- **Recall on planted bugs:** 4/4 in 4 of 4 runs.
- **Decoys:** never reported, by either model.
- **Token use:** GLM used about three times the tokens of Sonnet in both of its runs.

## What did not hold

- **Runtime.** The two GLM runs took 1m 56s and 6m 46s on the same runbook. Two
  runs per model is not enough to say which is faster.
- **Number of findings.** 5 and 6 for Sonnet, 7 and 9 for GLM.

## Unplanted defects the agents found

None of these were planted. Each is reproduced in `eval/proofs/unplanted.test.ts`,
except the last, which is arguable.

| Defect | Where | Sonnet 1 | Sonnet 2 | GLM 1 | GLM 2 |
|---|---|---|---|---|---|
| A lead deleted while its PATCH is in flight is re-inserted by `saveLead` | `src/store.ts:136` | yes | | yes | |
| Reminder runs can overlap and send the same reminder twice | `src/server.ts:36` | | yes | yes | yes |
| A deleted pagination cursor restarts the list from page one | `src/store.ts:112` | | yes | yes | yes |
| API key compared with `===` instead of a constant-time compare | `src/store.ts:76` | | | | yes |

No single run found all three reproduced defects. The author of the fixture
missed all of them.

## What the checker got wrong

The checker matches on file, line range and category. It does not read the finding.

- **It hid an unplanted defect twice.** The lead-resurrection finding sits on
  `saveLead`, which is also an accepted location for the planted lost-update
  bug. In runs `490e92db` and `170432a8` it was counted as a second match for
  that bug, so the first of those runs reported "extras 0" when it held one
  unplanted finding.
- **It credited a planted bug through a neighbour.** In run `90706d48` the agent
  filed the orphaned-reminder case under `data-integrity`, which the key does
  not accept for that bug, so it became an extra. The bug was still credited
  because a second finding one line below (a failing mail send aborts the run)
  used an accepted category.

Neither changes a pass or fail here. Both show that the extras count is not reliable.

## Limits

- One small fixture, four planted bugs, two decoys, two runs per model.
- The runbook's Context section states the delivery and versioning contracts,
  which points a reviewer at three of the four planted bugs.
- Extras were read by hand.

## Next iteration

1. Promote the three reproduced defects into the answer key, so the fixture gets
   harder using what the agents found.
2. Make the checker report repeat matches separately from extras.
3. Add a variant of the runbook without the Context section, to measure how much
   the stated contracts help.
4. Plant defects that need two files to see, and add more decoys.
