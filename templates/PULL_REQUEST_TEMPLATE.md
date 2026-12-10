## What and why
Plain words. What changed and why it matters.

## Card and decisions
Closes #N. Decision record, if this makes a "tell after" or "ask first" choice: docs/decisions/NNNN-name.md

## How it was checked
- [ ] Preflight passed locally on the head commit
- [ ] For content: every technical claim checked against its source, links added
- [ ] Anything not checked is listed here as "Not yet known"

## Review (posted as a comment by the auditor, not the author)
The auditor posts one comment in exactly this shape, for the current head commit:

`Review by <reviewer session or agent name>: pass at <full head sha>. Findings: none open.`

or `Review by <reviewer session or agent name>: not yet at <full head sha>. Findings: <list>.`

A push after a pass makes it stale, so the auditor reviews again.

Put an id of your own in the reviewer name, so the merge bot can tell you apart from the author: a `session_...` id the author does not have, or, if you cannot see a different one, a token you make up now, `rv_` plus 24 hex digits (`rv_$(openssl rand -hex 12)`). Never reuse an id that appears in the PR.

## Merge check (done by the merge bot, never the author)
When CI is green and the review passes, the author adds the label `ready-to-merge`. The bot then checks, and says so in one comment:
- [ ] CI is green on the head sha
- [ ] A `Review by ...: pass` comment names that same sha, from a session that did not author the PR
- [ ] Branch is up to date with main
- [ ] No guardrail path is touched (the merge bot, the secret scan, the autopilot stop and control logic, and anything else the project lists in its `protected-paths`) and no `needs-owner`, `major-release` or `hold` label. Those PRs the owner merges by hand.

## Needs the owner?
Nothing, or one plain sentence on what he must do or decide.
