# 0008: Merge bot without pull_request_target

Date: 10 Dec 2026. Decided by: the owner, on a decision card in the M365 project chat after the first public run of the bot failed. A card tap is not typed words: if a guardrail change needs his words, ask for one typed line.

## Decision in one sentence

The merge bot callers no longer use `pull_request_target` (or `pull_request`). They wake on `issue_comment`, `workflow_run`, `schedule` and `workflow_dispatch` only, and every one of those runs the default branch copy of the workflow.

## Why

On the first run in the public repo the bot ended as `startup_failure`. GitHub's message: "GitHub restricts `pull_request_target` on public repositories by default. To allow the event trigger, configure an Actions policy." Options were to allow it by policy, or to stop using it. Stopping is safer: a repo-wide policy for `pull_request_target` also covers every other workflow, now and later.

`pull_request` was rejected as the replacement. It runs the PR's own copy of the caller, and the caller holds `protected-paths`, so a PR could remove its own protection in the same PR. The four triggers above all run the default branch copy.

## What changes

- The label alone no longer wakes the bot. The order is now: add `ready-to-merge` first, then post the `Review by ...: pass at <sha>` comment. The comment wakes the bot (m365 requires the label to be there already).
- A green CI run on a PR wakes it too (so a pass posted while CI was still running is picked up), and a green push run on main lifts a freeze. A schedule every third hour is the backstop for a reversed order.
- Fork PRs: none of the triggers gives a fork PR a write token or secrets. The bot only reads the API and merges with the default-branch token. It never checks out or runs PR code. The repo setting "Require approval for all outside collaborators" stays on.

## Limits

- A label added after the pass comment can wait up to 3 hours (Assumption: acceptable, the order rule makes it rare).
- Unlabeling a block label (`hold` and so on) no longer wakes the bot, the schedule or the next comment does. That only delays a merge, never causes one.

Revisit on: if the 3 hour wait hurts, or GitHub changes the `pull_request_target` rule for public repos.
