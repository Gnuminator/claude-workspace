# Daily brief

The rule is in `docs/operating-model.md`, section 3, "How we spar". This file says how the brief is produced, so it can be rebuilt or changed.

## What runs

One scheduled task, "Daily brief", fires every day at 09:10 local time into the project's coordinator session. Assumption: 09:00 to 09:15 is the right window (not yet confirmed by the owner). The coordinator builds the brief and posts it in the project chat. Only the coordinator posts there, which is why the task fires into that session and not into a new one.

## What the coordinator reads

| Section | Source |
| --- | --- |
| Warnings | Top of the newest status comment on the autopilot work plan issue (#593 in M365), and any audit warning in open PRs |
| Decisions due | Open decision cards and asks in the project chat and threads that the owner has not answered |
| Disagreements to revisit | `Revisit on:` lines in `docs/decisions/*.md` whose date or trigger is due |
| New parked ideas | Rows added to the project's `docs/vision.md` parking lot since the last brief |
| Overnight autopilot outcome | The "Overnight outcome" line of the newest status comment on the work plan issue (#593). Left out when the autopilot is off or that comment is older than 24 hours |
| Merge check | Pull requests merged in the last 24 hours in each project repo, see "Merge check" below |

## Merge check

Added 3 Dec 2026 at the owner's choice ("Daily check in the brief", M365 whole project review, PR 590). Reviews are conventions, not locks: every session uses one GitHub login and the free plan has no branch protection. This check lets the owner see what the bot merged without slowing it down.

For each project repo, list the PRs merged in the last 24 hours (`gh api repos/<owner>/<repo>/pulls?state=closed&sort=updated&direction=desc&per_page=50`, keep those with `merged_at` in range). For each one, read:

1. The reviewer name from the last comment matching `Review by <name>: pass at <sha>`.
2. Whether that name contains a session id found in the PR's own body or commit messages (`session_...` or `cmsg_...`), or lacks a full session id. If yes, flag it: the reviewer is not independent. (The bot now refuses both since decision 0006, so this catches merges that bypassed it.)
3. Whether the PR changed any of these (`gh api repos/<owner>/<repo>/pulls/<n>/files`): `CLAUDE.md`, `docs/operating-model.md` (project or shared), validators and their tests (`content/validate*.py`, `content/tests/`, `tests/`), schemas (`content/schema/`), `package.json`.
4. Whether it merged without any `Review by ... pass` comment at all (a hand merge or a bypass of the bot).

How it appears in the brief:

- If any PR hits item 2, 3 or 4, the first line of the brief says so, for example `Merge check: #N changed CLAUDE.md (reviewer <name>)`. This line comes before every other section.
- Otherwise one short line: `Merged: 12 PRs, reviewers differ from authors, no check files changed.`
- Each flagged PR is named with its number and reason, no more.
- No merged PRs in the window: leave the line out.

This is a detective check. It does not block anything. Not yet known: whether it fits in the 150 word limit on a busy day. If it does not, keep the flagged items and drop the count line.

## One brief, not two

The autopilot planner used to send its own morning brief (a comment on the control issue plus a push notification). That is replaced. The planner still writes its status comment on every run, with an "Overnight outcome" line, and the daily brief reads it. The planner no longer sends a separate brief. To read it: take the newest comment on #593 (the work plan issue; the control issue #99 was retired on 3 Dec 2026, see M365 decision 0019) whose body starts with the word "Status", and use its last line that starts with "Overnight outcome:". This is set in `docs/autopilot/planner.md` in m365 (merged in PR 276 on 3 Dec 2026).

## Rules

- Under 150 words. Sections with nothing in them are left out.
- If everything is empty, post nothing.
- A question for the owner goes on a decision card, not in the brief.
- No em dashes. Plain words. Label assumptions.
- Times in the owner's local time zone.

## Stopping or changing it

The owner says so in the project chat, or the coordinator removes the scheduled task. Review after two weeks (see decision 0005).
