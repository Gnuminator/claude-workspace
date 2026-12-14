# 0015: Merge bot may merge a plain new snapshot pin of a listed repo

Date: 2026-12-14. Status: Proposed (the merge bot is a guardrail, so the owner merges the PR by hand). Builds on decision 0009. Owner choice: Christian picked "A plus B" on the project card, 14 Dec 2026, after the coordinator asked why so many PRs needed a hand merge.

## Why

Every new snapshot of the m365-baselines repo is a new pin file in m365 (`content/kb/pins/m365-baselines-<8 hex>.json`) with a new commit. Decision 0009 lets the bot merge only path additions to an existing pin, so each snapshot was a hand merge: 5 on 14 Dec (m365 PRs 341, 365, 397, 404, 429). The pin is always the same repo, the same licence and the same attribution, so the rule was stricter than the real risk. A pin only names which snapshot records may cite; each record's quotes still have to match that snapshot in CI.

## What changes

One new optional input, `auto-pin-repos` (one owner/repo per line). Left empty, nothing changes. For a repo on the list, a NEW pin file passes the pin rule only when code confirms all of these (the reviewer is not trusted for any of them):

- the file is a plain `source-pin/1`, its repo is on the list and already has at least one pin on the default branch, and its id is the repo name plus the first 8 characters of its commit;
- every field except `id`, `commit`, `retrieved`, `lastSeenLive`, `licenceUrl`, `notes`, `storage` and `pathScope` equals the same field of an existing pin of that repo (branch, status, licence, licenceCheck, attribution and any extra field), and `licenceUrl` differs only by the commit;
- `pathScope` is exactly the union of the existing pins' `pathScope` for that repo: no widening, no removal;
- the commit is on the pin's branch of that repo and is not older than the commit of any of the 10 existing pins with the latest `retrieved` date (read from the GitHub API; older pins are assumed to be ancestors of those, Assumption). This keeps the API calls small however many pins there are;
- every existing pin of the repo is still used for the field and `pathScope` checks;
- any read error, odd value or more than 300 existing pins of the repo (or more than 400 files in the pin folder) is a reason to refuse. Raised from 40 on 14 Dec 2026, before it could bite at several snapshots a day.

Still the owner's: widening or removing `pathScope` (for example adding purview or graph), a new repo, a changed licence or attribution, a changed branch, every edit to workflows or the bot.

## What can go wrong (honest)

- A bug in this check. Mitigation: tests for every refusal and for the happy path, and the owner merges this change by hand.
- A pin of a commit on the branch that nobody read. Accepted: the commit is on our own baselines repo, and records citing it are still checked in CI.
- Other files in the same PR (for example NOTICE) are judged by the normal rules, not by this one. The independent review covers them.
- The check asks GitHub about the baselines repo with the job token, which works because that repo is public. If it becomes private the check fails closed and pin PRs go back to the owner.

Undo: empty `auto-pin-repos` in the m365 caller.

Revisit on: 2026-12-28, or at once if a pin lands that should not have.
