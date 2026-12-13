# 0011: Preflight job timeout raised from 10 to 25 minutes

Date: 2026-12-13. Status: Proposed (a workflow change, so the owner merges it by hand).

## Why
The reusable preflight job in `.github/workflows/preflight.yml` stopped runs at 10 minutes. On 12 Dec 2026 the m365 preflight was cancelled at the 10 minute mark on several pull requests (m365 PR 105 twice, PR 128, others), while the same preflight passes locally in about 3 to 6 minutes. When several jobs run at once the hosted runner is slower, so a healthy run can cross 10 minutes. A cancelled required check blocks the merge bot and needs a manual re-run.

## What
`timeout-minutes` of the `preflight` job: 10 becomes 25. Nothing else changes.

## Options
- Keep 10 and re-run cancelled jobs by hand. Costs a person or a session every time, and hides real hangs among false ones.
- 25 minutes (recommended). Four times the normal run, still stops a real hang quickly.
- No limit. A hung job could hold a runner for 6 hours.

## After the merge
Each repo that calls this workflow pins it by commit sha (m365 `ci.yml`). Bump that pin to the new commit in a separate pull request per repo.

Revisit on: when the median preflight run time passes 12 minutes.
