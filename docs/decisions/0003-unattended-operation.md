# 0003: Backlog shape and unattended operation

Date: 3 Dec 2026. Status: **working answers in use, waiting for the owner's merge of this PR** (it edits the operating model, which is ask-first). Design: `docs/unattended-operation.md`. Installed in M365 as `docs/decisions/0008-autopilot.md`.

## History

- 14:37 UTC: the owner asked how the backlog is split and how work can continue while he is away. We proposed five decisions, D1 to D5.
- 14:43 UTC: he said no overnight runs yet, fundamentals first.
- 17:32 UTC: after PR 44 merged the owner reversed that and asked to get the autonomous run going, so it can run unattended. That is the ask. The coordinator relayed the settings below as working answers. They are ours, not his words, and are recorded so he can change them.

## Decisions and working answers

D1. The shape: epics, area issues, task issues written just in time, plus a planner, worker slots and a reviewer as scheduled tasks driven by a control issue. Answer: yes.

D2. Burn level. Answer: start with 2 workers, a reviewer and the planner. The planner may recommend 4 later if the first runs survive limit hits cleanly. Stop time: set by the owner. Reason for not starting higher: we do not yet know what a limit hit does to running sessions.

D3. Edit the shared rules. Answer: applied in this PR: a 3 hour stale claim rule for unattended workers, the "Unattended mode" subsection of the operating model, back pressure, the control issue as stop switch. Epic, area and task levels use title prefixes, not new labels. This PR changes the operating model, so the owner merges it by hand.

D4. The merge bot (claude-workspace PR 4, M365 PR 66). Answer: done, live.

D5. Learn MCP connector in scheduled runs. Answer: off for now. Revisit after a spot check shows it improves answers.

## Alternatives considered

- Write all tasks up front: rejected, they go stale and nobody can order hundreds.
- One long session per area: rejected, a session cannot run for hours without hitting its context and the limit.
- Planner that spawns workers from the start: not yet, whether a fired session may start others is not known.
- Housekeeping in GitHub Actions instead of the planner: better long term, because it keeps running when the Claude limit is hit and costs no usage, but a workflow change is ask-first. Later PR.

## Not yet known

Whether scheduled runs start in this project (the dry run answers it), what happens at a limit, whether the weekly figure can be read, how many scheduled tasks and parallel sessions are allowed, the real duration of an S and M task, and what exactly expires on 10 Dec.
