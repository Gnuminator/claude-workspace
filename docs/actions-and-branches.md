# GitHub Actions minutes and branch cleanup

Labels: **Documented** (read in GitHub's docs on 2026-12-03), **Measured** (seen in our own runs), **Estimate**, **Assumption**.

## How many Actions minutes do private repos get on Free?

- Documented: GitHub Free includes 2,000 Actions minutes per month and 500 MB storage for private repos. The billing page states the allowance as $12 of compute per month, which is the same thing at $0.006 per minute for a standard Linux runner. It resets each billing cycle.
- Documented: if no payment method is on the account, usage is **blocked** once the allowance is used. Nothing is charged. With a payment method, extra use is billed unless a budget stops it. The owner has no spend approved, so the safe state is: no payment method, or a budget of $0 with "stop usage when budget is reached".
- Documented: usage is billed to the repo owner, whoever triggered the run. Public repos are free.
- Not stated in the pages read: whether minutes are rounded up per job. GitHub has long rounded each job up to the next whole minute (Assumption for the current rules). We plan as if each run costs at least 1 minute.

## Our usage

- Measured: the m365 CI run (`sh scripts/preflight.sh`) takes about 10 seconds. So each run bills about 1 minute.
- Runs happen on every push to a PR and on every push to main. Estimate: about 4 runs per PR (open, a fix or two, merge). 10 PRs a week is about 40 minutes a week, roughly 170 a month. 40 PRs a week is about 700 a month. Both are well under 2,000.
- What would change this: a browser smoke test (3 to 5 minutes per run) and several repos sharing the one allowance. At 5 minutes and 40 PRs a week we would be near 3,500 a month, over the limit. So heavy checks must be added with the budget in mind.
- Merge bot (Estimate, to measure): each run is one short job, billed as about 1 minute. It runs when the label is added, when a review comment appears, and when CI finishes on a PR (all other events are skipped by the caller's `if`, and skipped jobs cost nothing). Plan for about 3 runs per PR, so 40 PRs a week is about 500 minutes a month on top of CI, giving roughly 1,200 a month in total, still under 2,000 but no longer a huge margin. Levers if it gets tight: drop the `workflow_run` trigger in the caller (the label and review comment still wake the bot, agents just add the label last), or run it only on label events.
- Reusable workflows (this repo's `preflight.yml`) should cost the same as a normal job. Assumption, not stated in the docs read.

## Options if minutes become tight

| Option | What it means | Cost and catch |
| --- | --- | --- |
| 1. Keep checks lean (recommended) | Keep CI at the fast preflight. Run slow checks (browser tests) only on main or only when relevant files change. Preflight already runs locally before every push, so CI is the safety net, not the first run | Free. Nothing to maintain. |
| 2. Run checks only in the agent session | Skip CI and rely on local preflight plus the independent review | Zero minutes, but nobody checks "clean machine" results and self-repair on main loses its trigger. Weaker. |
| 3. Self-hosted runner on a private machine | A small program on the machine runs the jobs. Free of the allowance today. GitHub announced a $0.002 per minute charge for self-hosted runners from 2026-03-01 and then postponed it with no new date (Documented), so it could return | Security: a private repo's workflows run code from every PR on a machine inside a private network. A bad or compromised branch could reach that network. Needs hardening (separate user or container, one job per fresh environment, its own VLAN, no secrets on it). Also needs upkeep and the machine must stay on. Not now. |
| 4. Pay | A payment method plus a budget cap | Needs the owner's ask-first approval. Not needed at current usage. |

Recommendation: option 1 now. Measure real monthly use after two weeks (Settings, Billing and plans, Usage on GitHub) and revisit only if it passes 70 percent of the allowance. A self-hosted runner stays a later idea with the hardening listed above.

## Branch cleanup

Agents create many `claude/...` and `lane/...` branches. m365 had 8 of them at the time of writing. They should disappear on their own.

Authority: any agent or planner may delete a branch whose PR was merged (tip unchanged) and that has no open PR. Agents never delete a branch that has unmerged commits and an open PR, and never delete unmerged work on their own: that is reported to the planner instead.

Two layers:

1. Setting "Automatically delete head branches" in each repo (Settings, General, Pull Requests). Deletes the branch the moment its PR merges. Verified: Claude cannot change repo settings from these sessions (HTTP 403, "Repository settings writes are not permitted"), so the owner clicks it once per repo. Whether the setting exists on Free private repos is not stated in the pages read; it has historically been available on all plans (Assumption).
2. `.github/workflows/branch-cleanup.yml` here, called daily from each project. It deletes branches that match `claude/` or `lane/` when a PR merged into the default branch (merge, squash or rebase) used exactly that branch tip and no open PR uses the branch, so an empty new branch or one with later commits is kept. Branches idle for 30 days that fit neither case are listed, never deleted. It needs no settings change. It costs about 1 minute a day per repo, about 30 a month (a run with many branches may bill 2 minutes, so budget up to 60). That is on top of the usage figures above, which stay well under 2,000. Not yet tested with dry-run false on a real branch: set `dry-run: true` the first time to see what it would delete.
