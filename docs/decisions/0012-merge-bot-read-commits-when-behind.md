# 0012: Merge bot reads main commit by commit when a branch is far behind

Date: 2026-12-13. Status: Proposed (the merge bot is a guardrail, so the owner merges the PR by hand). Builds on m365 decision 0017 (merge a passed PR that is behind main when no file overlaps).

## Why

The bot already merges a passed PR that is behind main when no file changed on main also changes in the PR. But GitHub's compare call lists at most 300 files and does not say when it cut the list. So the bot treated 300 or more changed files as "cannot tell" and refused. Record migration batches change about 27 files each, so after a dozen merges main has passed 300 files, and every waiting record PR was refused, needed a branch update, a CI re-run and a new review. The bot merges about one PR per 10 minutes, so the queue went stale faster than it drained.

## What changes

1. When the list hits 300 files, the bot reads each commit that landed on main on its own (a squash merge commit is small) and rebuilds the full list. Up to 100 commits and 1,000 files per commit. If anything is too big, cut, a merge commit, or unreadable, it still refuses (fail closed).
2. New safety rule: if any file that changed on main since the PR started is a guardrail path (the caller's protected-paths list), a behind PR is refused. A new validator or schema may mean the PR's green checks no longer mean the same thing, so the PR must be updated and reviewed again. This applies to all sizes, not only the 300 file case.

## What stays protected

- A PR that touches guardrail paths still goes to the owner.
- The review pass must still name the exact head sha.
- Overlap on any file (renames count both names) still stops the merge.
- CI green at the reviewed head, red-main freeze, and the post-merge CI run are unchanged.
- Reviewer identity checks (decision 0006) are not touched.

## Not done here

A full test merge onto current main with the validators run on the result. The bot is a generic reusable workflow and does not know a repo's validators. The post-merge CI run plus the red-main freeze catch any cross-file clash after the fact. Option C (the bot updates stale branches itself) is a possible next step.

Revisit on: a clash lands on main after a behind merge, or main moves more than 100 commits while a PR waits.
