# 0004: Hand merge only the guardrails

Date: 3 Dec 2026. Decided by: the owner, in the M365 project thread, choosing "Keep only the guardrails" (relayed by the coordinator at 19:29 UTC). The list and wording were drafted by us to fit that choice.

## Decision in one sentence

The merge bot merges every PR after an independent review pass, including the operating model and `CLAUDE.md`, here and in every project. The owner hand merges only the guardrail paths.

## Why

Hand merging every operating model or workflow change kept playbook fixes waiting while the autopilot ran on the old text. The review and CI still apply to everything. Only files that could switch off the safety net stay manual.

## The guardrail paths

- The merge bot and everything that can run with a write token: the whole folders `.github/workflows/` and `.github/actions/`, and `.claude/`. Whole folders, not just the bot file, because a new workflow file could switch the bot or its `needs-owner` check off and the bot would still merge it (found in the independent review of this PR).
- The secret scan: the scanner and its allow list.
- The autopilot stop and control logic.
- The control issue guard (Not yet known: no such file exists today, so its path is added when it is built).

Each project passes its own list as `protected-paths`. The shared default is the three folders above. A project may add files whose change would switch a listed guardrail off. M365 adds preflight, the scanner tests, `scripts/autopilot/` and the whole folder `docs/autopilot/` (see M365 decision 0011), and this repo adds the bot's tests and the caller template.

## Merge bot in this repo

This repo now calls the shared bot through `.github/workflows/merge-bot-caller.yml`, pinned to a full commit sha like M365's. The self check workflow (named "Self check") is the CI the bot waits for, and got a `workflow_dispatch` trigger so the bot can start it on main after a merge.

## What this gives up, said plainly

- The operating model and `CLAUDE.md` files can change without the owner reading them first. He still sees every PR and can revert. The reviewer must read those PRs with extra care.
- A session can still merge by hand around the bot (decision 0002, limit 1). Unchanged.

## Not yet known

- Whether the live bot proof (decision 0002, "Status and proof") has run yet.
- That the bot works from a caller inside the repo that holds the reusable workflow. Assumption until the first PR here is merged by the bot.
