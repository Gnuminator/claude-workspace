# 0014: Merge bot batches record-only PRs and starts one main run per batch

Date: 2026-12-13. Status: Proposed (the merge bot is a guardrail, so the owner merges the PR by hand). Builds on decision 0012 and m365 decision 0017. Owner choice: Christian picked "build A, judge Tuesday 15 Dec morning, extend the trial if needed, org move only if A is not fast enough" (project card, 13 Dec 2026).

## Why

After every merge the bot starts a main CI run and waits for it to finish green before it looks at the next PR. Main CI takes about 9 minutes (average of the last 100 runs, 6 to 14). So the bot can land about 5 to 6 PRs an hour, however many are ready. On 13 Dec passed record PRs waited 40 to 90 minutes. In the same 100 main runs 78 were green, 21 cancelled and none red, so the wait caught no real failure in that window (Assumption: the cancelled runs were timeouts or reruns, not hidden failures; not opened one by one).

## What changes

Two new optional inputs. With both left alone, nothing changes.

1. `batch-paths` (one path or folder per line). A PR is batchable when every file it changes (renames count both names) is under one of these. Needs `freeze-when-main-red` on and a `post-merge-workflow`.
2. `batch-max` (default 5, whole number 1 to 20, anything else counts as 1).

For a batchable PR the bot:
- does not wait for a main run that is still going,
- does not start a main run after the merge, and does not wait for one,
- starts ONE main run at the end of its run if it merged any batchable PR (a non-batchable merge in the same run starts its own run, which also covers the earlier ones).

Safety cap: before merging any PR (when `batch-paths` is set) the bot counts the commits on the default branch since the head of the latest green main run. A record-only PR waits at `batch-max` or more. Every other PR waits at 1 or more, so a non-record PR never lands on top of unchecked batch merges. If the count cannot be told (no green run, no head sha, read error), everything waits. Hand merges count too. The count is in commits: with `merge-method: squash` one PR is one commit, with `merge` it is the PR's commits plus a merge commit, so the cap is stricter than "5 PRs". The `fixes-main` bypass label skips the cap, as it skips the freeze.

Getting unstuck (a waiting PR must never depend on luck):
- A run started with the bot's own token does not wake the bot when it ends. So when a PR waits on the cap, the bot run starts a main run if none is going (also when the batch run was cancelled), waits for it as the one-merge path always did, and then starts its own next run. Green or still going leads to another look. Red or cancelled stops: a red main freezes merges until fixed, a cancelled run is restarted at the next wake-up (the 3 hourly schedule at the latest).
- The wait is skipped when the run has already used about 10 minutes of its 15 minute job limit, then the schedule is the backstop. A PR that waits only for the owner (a guardrail path) never makes the bot wait.

## What stays protected

- Every PR still needs CI green at its own head sha and the independent review pass at the same sha.
- Guardrail paths, pin rules, delete-protected paths, block labels and reviewer identity checks are untouched. `batch-paths` only skips the main run wait, it never lifts a protected path, so a guardrail PR still goes to the owner. The caller must still never list guardrail folders in `batch-paths`.
- A red latest finished main run still freezes every merge, record-only or not, except PRs with the bypass label. A red run that finishes after a batch freezes the next merges.
- Non-record PRs keep the old rule: one merge, then wait for the main run.

## What can go wrong (honest)

- The combined tree is tested after the merge, not before. Two record PRs can each pass alone and fail together. From the validators this needs a cross reference between records of different PRs (a link target removed by one and added by the other, or a cycle made by two PRs). Same-name files conflict at merge time and are caught by GitHub. Not yet known how often this happens; the trial counts it.
- A bad combination can sit on main for about 9 minutes, up to `batch-max` merges deep, until main CI ends red and the freeze holds. Repair: revert the newest PR or fix forward with the `fixes-main` label.
- Failures are attributed to the batch, not to one PR. Mitigation: small `batch-max`, oldest first.

## Trial

Starts when the m365 pin bump merges. Judged Tuesday 15 Dec 2026 morning on: merges per hour, wait from review pass to merge (average and worst), red or cancelled main runs, any bad combination on main. A decision card is due then. Fallback: set `batch-paths` empty in the m365 caller, which restores the old behaviour at once.

Revisit on: 2026-12-15 (judge the trial; extend it if the numbers are unclear), or at once if a bad combination lands on main.
