# 0002: Merge bot

Date: 3 Dec 2026. Decided by: the owner, in the M365 project thread. His words (message sent 2026-12-03 14:30 UTC): "a few times already, we've gotten the I could not merge ... we need to automate that so the threads can merge as necessary." The design below is autonomous, written by us to fit that request. This is a change to how the operating model works, which is ask-first, and his message is the ask. It also records his standing approval for routine merges (see "Standing approval").

## Decision in one sentence

A GitHub Action, the merge bot, merges a pull request when it carries the label `ready-to-merge` and the operating model's checks hold, so agents add a label instead of merging.

## Why

Agents kept being blocked when they tried to merge, even when every rule was met. Two causes. The agent's own safety checks refuse a merge made under the owner's login without his word at that moment, and every agent acts under that login, so GitHub also could not tell author from merger. The bot fixes both: the merge is made by `github-actions[bot]` using the workflow's own token, a different actor from the author, and the decision to merge is the written rule rather than an agent's judgment in the moment.

## How it works

- Reusable workflow `.github/workflows/merge-bot.yml` here. Each project calls it from a small file (`templates/merge-bot-caller.yml`), pinned to a commit sha.
- It wakes on: the label being added, a new `Review by ...` comment, CI finishing on a PR. Then it looks at every open PR with the label.
- It merges only if all hold: not a draft; CI checks on the head sha have finished and passed (and at least one exists); a comment `Review by <name>: pass at <full head sha>. Findings: none open.` from someone with access, with no later "not yet" for that sha; the reviewer name does not contain a session id found in the PR text or commit messages; the branch is not behind main; no merge conflicts; no ask-first path touched; no `needs-owner`, `major-release` or `hold` label.
- The merge call carries the head sha, so GitHub refuses if a push lands in between.
- After a merge it posts one comment saying what it checked, and starts the project's CI on main by hand (merges by the Actions token do not trigger push workflows, per GitHub's documentation; Assumption until our first run shows it).
- If it does not merge, it says what is missing, once per distinct state, on the PR.
- It runs from the default branch (since decision 0008 by `issue_comment`, `workflow_run`, `schedule` and `workflow_dispatch`, no longer `pull_request_target`), never from the PR's own files, and it never runs code from a PR. A PR cannot edit the bot's own rules (it can still change what CI checks, see limit 6).
- Tests: `tests/merge-bot.test.mjs` runs the exact script from the workflow against a fake GitHub (35 cases), in `self-check.yml`.

## Ask-first items kept out of the automatic path

Update 3 Dec 2026 (decision `0004-keep-only-the-guardrails.md`): the list below is replaced by the guardrail paths. The default of `protected-paths` is now the folders `.github/workflows/`, `.github/actions/` and `.claude/` (not only the bot file: a new workflow file gets a write token and could switch the bot off), and each project passes its own longer list (M365: the bot, CI and preflight, the secret scan, the autopilot stop and control logic). The operating model, `CLAUDE.md` and the other workflows are now merged by the bot after an independent review. Callers pinned to the older sha keep the old default until they pass their own list or bump the pin. Text below is the original design, kept for the record.

Original (until 3 Dec 2026 evening): the bot refuses to merge a PR that changes `docs/operating-model.md`, `CLAUDE.md`, or anything in `.github/workflows/`, `.github/actions/` or `.claude/` (the bot, CI and agent rules), or that has `needs-owner`, `major-release` or `hold`. The owner merges these by hand. Tags and releases are not PRs, so the bot never makes them.

Why a path rule and not "the owner adds an approval label": every agent and the owner share one GitHub login, so GitHub cannot tell who added a label. A label would approve nothing.

## Standing approval

The owner approves routine merges by this bot, in every project that installs it, as long as the checks above hold. Source: his message of 2026-12-03 14:30 UTC in the M365 project thread. This does not cover the ask-first items above or anything in section 3 of the operating model.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| GitHub's own auto-merge | Not available to rely on: it is off, and branch protection and required checks are not offered on Free private repos (M365 decision 0003). It would also merge without the review comment check. Rejected. |
| Keep a planner or coordinator session merging by hand | This is what kept stalling. Rejected. |
| The owner merges everything | Defeats the point. Kept only for ask-first items. |
| A separate GitHub App or bot account with its own token | Cleaner identity, but needs a new account or app and a stored secret: ask-first, extra risk. Not now. The Actions token is enough. |
| Merge as soon as the label is added, without the checks | Would make a label equal to approval, and an author adds the label. Rejected. |

## What this does not give us (limits, said plainly)

1. Not enforcement. On Free, anyone with write access can still merge by hand around the bot, and every agent has that access under the owner's login.
2. The bot cannot prove the review is independent. An author who writes a made-up reviewer name in a comment would get a pass. The session id rule catches only the accidental case. The real protection is that agents follow the review rule, as before; the bot just stops mistakes and removes the stalling. Update 5 Dec 2026 (decision `0006-reviewer-name-check.md`): the name rule is now stricter (full session id required, never an author's), but it is still a name check, not proof.
3. A PR that adds the label before its review is posted simply waits. It can sit forever if nobody posts a review; the planner's stale-claim check covers that.
4. Update 3 Dec 2026 (M365 decision 0017): a project can now switch on `allow-behind-without-overlap` (a passed PR that is behind main still merges when no file changed on main overlaps its files) and `freeze-when-main-red` (no merges while the latest main CI run is red, except a PR labelled `fixes-main`). Both default to off. The remaining risk, said plainly: two PRs that touch different files can still break each other (a script changed in one and its test in the other), and CI ran on each PR's own head, not on the merged result. The only net for that is the freeze: the bot does not merge while a main run is going or red, so one merge is checked on main before the next lands (with the freeze on, the bot waits inside its run for the main CI run each merge started, up to 4 minutes, and merges the next PR only if that run is green; a run started with the bot's own token does not wake the caller when it ends, so waiting in the run is the dependable way to see it). Original text: When the bot merges one PR, any other labelled PR is then behind main, and the sha rule means it needs update plus a new review. Fine at current volume. If it hurts, the option is to allow the bot to update the branch itself and accept a fresh review that is only about the update; that changes the operating model, so it would be a new ask.
5. Actions minutes: roughly 3 bot runs per PR, about 1 minute each (Estimate). See `docs/actions-and-branches.md`.
6. A PR can change what CI checks (for example `scripts/preflight.sh` or `package.json`) and so turn CI green without real checks. The bot cannot see that. The independent review is the defence, so the reviewer must read changes to the checks with suspicion. Projects can add such files to `protected-paths` if they want the owner to merge them.
7. The bot only wakes on: the label, an unlabel of `hold`, `needs-owner` or `major-release`, a draft marked ready, a review comment, and a finished `CI` workflow run. If a PR still sits unmerged after the problem is fixed (for example GitHub took too long to work out mergeability, or some other workflow finished last), the recovery is to remove and re-add `ready-to-merge`. The bot's comment says so.
8. Merging checks "behind main" twice (before and just before the merge call), but the two are separate API calls, so a hand merge landing in the last milliseconds could still slip through. GitHub offers no way to close that gap on Free.
9. The caller pins the bot by commit sha. Any later change to the bot needs a pin bump in each project, which touches `.github/workflows/`, so the owner merges it by hand.
10. The review name check refuses a pass if the reviewer name contains any `session_` or `cmsg_` id found in the PR body or commit messages. A reviewer id quoted in the PR body would cause a wrongly refused pass (rare; the bot says why).
11. `actions/github-script@v7` is not pinned to a commit sha (it is an official GitHub action).

## Status and proof

Built and unit tested on 3 Dec 2026. Live proof (a throwaway PR merged by the bot in m365, plus refusals for a missing review and for an ask-first path) is pending until the bootstrap PRs are merged; results will be added here.

## Not yet known

- Whether the Actions token can start a `workflow_dispatch` run on main in this account (the bot reports clearly if not).
- Review of PR 4 (independent, not the author) rested mostly on knowledge of the GitHub API and Actions, not on lookups. Only the concurrency rule was checked in the docs. Everything else is Assumption until the live proof.
- Whether Free private repos need "Read and write permissions" switched on in Settings, Actions (adopting.md says what to click if the first run fails).
