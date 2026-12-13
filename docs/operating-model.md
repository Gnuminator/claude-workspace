# Operating model (shared)

How the owner's projects are run: who does what, how decisions get made, how work becomes merged code, and how much of it can continue without the owner at the keyboard. This file is shared by every project that adopts this repo (see `docs/adopting.md`). Project-specific parts (hosting, rollout, project decisions) stay in each project's own repo.

Origin: written for the M365 project on 2026-12-03 from lessons in an earlier code project, then moved here so it exists once. Changes to this file are reviewed like any other and merged by the bot (decision `0004-keep-only-the-guardrails.md`); before 3 Dec 2026 they were ask-first.

## 1. What we learned from the past work

Source: a Claude Code usage report on an earlier code project (several hundred sessions over about two months). The summary below is our reading of it, not a quote.

What worked and we keep:

| Practice | Why it worked |
| --- | --- |
| One planner session launches parallel lanes, each with one claimed backlog item | High throughput, small reviewable PRs |
| Strict definition of done: tests, review, green CI on the exact commit, live check, then hand back unmerged | About 90 percent of sessions ended "mostly" or "fully" achieved |
| Review by a stronger model with a delta review after fixes | Caught real design bugs before merge |
| Verifying in a real browser or on the real host, not only unit tests | Features worked, not just passed |
| Guardrails as hooks and gates instead of nagging mid-task | Quality did not depend on the owner watching |
| Written handover to a successor planner | State survived a session ending |

What hurt and we design against:

| Problem | Size in the report | Fix in this model |
| --- | --- | --- |
| Code pushed before local checks were really green, then several CI fix cycles | "Buggy code" was the top friction at 132 events | A required local preflight before any push (section 5) |
| Lanes ran out of context before opening a PR | About ten sessions, one wasted several hundred thousand tokens reading | Draft PR after the first green commit; explorers are subagents; lane context budget (section 6) |
| One red check on main blocked six finished PRs while new lanes kept launching | Days of blockage | "Stop the line" rule: red main is fixed before any new lane starts (section 5) |
| Agents used sed or Python to edit files and hooks blocked it, or it mangled files | At least six sessions | Say "Edit tool only" in every lane brief and the CLAUDE.md |
| The owner steering through status reminders and priority calls | Most of the messages | Coordinator reports on a fixed shape and only escalates real decisions (section 3) |
| Planner and the owner lost status through miscommunication | Several sessions | One source of truth for status: the GitHub board and the PR itself (section 4) |

Important difference: that project was a mature codebase with a heavy CI gate. This one is a young prototype with no CI yet. We should copy the discipline, not the full machinery, and add machinery only when a failure shows we need it.

## 2. Roles

Plain version: the owner sets direction and owns the few real decisions. One coordinator talks to the owner. Planners own an area and run workers. Workers do one task each. Auditors check work with fresh eyes.

```
The owner (director)
   |
Coordinator (the project chat; the only one who talks to the owner by default)
   |
Planner / steward (one per active area, for example "content" or "platform")
   |
Lane workers (one task each, short lived)       Readers (cheap, read only)
                                                 Auditors (fresh eyes, read only)
```

| Role | Does | Does not | Suggested model tier |
| --- | --- | --- | --- |
| The owner | Sets goals, picks between real options, approves anything public or costly, owns major releases | Does not need to read code, review PRs line by line, or run commands | n/a |
| Coordinator | Turns goals into backlog items, keeps the decision log and the board current, starts planners, summarizes for the owner in plain language | Does not write feature code; does not decide architecture alone | Strongest available |
| Planner (steward) | Owns an area: slices work into lane-sized items, launches lanes, runs the merge gate, keeps main green, writes handovers | Does not hold the whole codebase in its head; reads through Reader subagents | Strong (Opus class) |
| Lane worker | Implements one backlog item, tests it, opens a PR, hands back (adds `ready-to-merge` once CI is green and the independent review has passed) | Does not merge, does not change architecture, does not start other work | Mid (Sonnet class) |
| Reader | Searches and summarizes code or docs so others keep their context | Writes nothing | Cheapest (Haiku class) |
| Auditor | Independent review of a PR, a plan, or a content batch; also checks claims against sources | Does not fix; reports findings | Strongest, and a different session from the author |

Who reports to whom, and where:

- Workers report to their planner, in the PR description and a short handover file in the PR (section 6). Not by chat message unless blocked.
- Planners report to the coordinator, in a weekly or per-batch status note on the board and a short message when something needs attention.
- The coordinator reports to the owner in the project chat, using the format in section 3.
- Anyone reading a PR should be able to tell what is done, what is left, and what to do next without asking. That is how successors pick work up.

Start small. For this project, begin with the coordinator, one planner, and at most three lanes at once. Add a second planner only when two areas truly run in parallel (for example platform and content).

## 3. How decisions are made and shown

The owner is not an expert and expects us to be, so the rule is: we do the thinking, the owner does the choosing, and only for choices that really are theirs.

### Three tiers

| Tier | Examples | What happens |
| --- | --- | --- |
| Autonomous | Fixing bugs, refactors inside one area, writing content that follows the existing schema, test additions, docs, naming, choosing a library for a small internal job | Do it, record it in the PR. No ask. |
| Tell after | Reversible choices with some cost: a new dev dependency, a new folder layout, adding a CI check, choosing a validation approach | Do it, mention it in the next status note with one line of why. The owner can say "undo". |
| Ask first | Anything public or hard to reverse, anything that changes the project's direction, spending money, new accounts or connectors, choosing the site framework, hosting and domain, launching or making the repo public, changing how this operating model works | Stop, present a decision, keep working on the recommended path only if it can be undone cheaply |

Rule of thumb: if it can be undone in a PR revert, it is not the owner's decision. If it affects who can see the site, what it costs, or what the project is, it is.

### Push back (standing rule, added 3 Dec 2026)

Requested by the owner in the M365 project thread on 3 Dec 2026. The exact wording below was written by us and is pending the owner's OK, because changing this model is ask-first. Decision record: `docs/decisions/0001-push-back-rule.md`.

The owner has said their knowledge is not perfect and wants us to push back when an idea or decision looks weak, however it is phrased. An agent that only does as told is not useful to him. So:

1. When a request looks like a bad idea, say so plainly before doing it, with the reason and the named facts behind it. Not "you could consider", but "I think this is a mistake because X".
2. Offer a better option, and say what it costs.
3. If the owner still wants his version, do it, unless it would break an ask-first rule or put something at risk (leaking a secret, deleting data, locking someone out, spending money, making something public). His decision stands once he has heard the objection, within the tiers above: it never skips a review or an ask-first step. Record it in a decision file with the objection noted, so it can be revisited.
4. Do not invent objections to look independent. Push back when there is a reason, and agree plainly when there is not.
5. If the owner's statement seems to contradict an earlier decision or a verified fact, name the contradiction and ask which one he means. Do not silently pick one.
6. When the owner questions our work, we treat it as a request to explain, not as an order to change. In the same way, when we challenge him, it is an honest challenge, not a veto.

### How we spar (added 3 Dec 2026)

Sparring is how the owner and the agents think together before anything is decided. It builds on the push back rule above. The owner agreed points 1 to 5 in the M365 project thread on 3 Dec 2026 and chose the daily rhythm in point 6. Decision record: `docs/decisions/0005-sparring-process.md`.

1. **Proposing.** Either side can raise an idea. An agent's proposal always has the same parts: what it is, why, the options, a recommendation, and which parts are assumptions.
2. **Challenging.** Agents push back with reasons whenever something looks weak, including the owner's ideas (rules above). The owner can overrule. When he does, the disagreement is written down (see "Writing a disagreement down" below) so it can be revisited later.
3. **Deciding.** Anything that needs the owner goes on a decision card, never buried in a post. Every decision lands in `docs/decisions/` with its reason.
4. **Who decides what.** Small, reversible choices (the autonomous and tell after tiers) are made by the agent. Only the tell after tier is told to the owner afterwards. One-way doors are the owner's and are the ask first tier in this section: scope, publishing, money, this operating model, and anything that runs on his accounts.
5. **Ideas.** New ideas are parked in the project's `docs/vision.md` with the agent's honest view, including "not worth it" when that is the view. Nothing is built from the parking lot without a decision.
6. **Rhythm: one daily brief.** A short brief each morning, described below. We chose it over a weekly review because decisions and disagreements go stale in a week, and a short daily note is cheaper to read than a long weekly one. Revisit if the brief turns into noise.

#### Writing a disagreement down

When the owner overrules an objection, the decision file for that choice gets a section headed `Disagreement` with three lines: what the agent objected to and why, what the owner decided, and `Revisit on: <date or trigger>`. The date or trigger is the agent's suggestion (for example "after the first 20 facts are audited"). Agents agree to follow the decision in the meantime. The daily brief lists any `Revisit on:` that is due.

#### The daily brief

One brief a day, in the project chat, from the coordinator. It replaces any separate morning brief from the autopilot planner, so there is one brief and not two (see `docs/daily-brief.md`).

Contents, in this order, and each section is left out when empty:

1. Warnings (anything the autopilot or an audit flagged).
2. Decisions due: open decision cards or asks that wait for the owner, each with the recommendation.
3. Disagreements to revisit: `Revisit on:` entries that are due or due soon.
4. New parked ideas since the last brief, one line each with the agent's view.
5. Overnight autopilot outcome: from the latest status comment on the control issue, a few numbers and the best items. Left out when the autopilot is off.

On a day when all five are empty, nothing is posted. Length: under 150 words. Questions in the brief go on decision cards, not in the brief text.

### How a decision is presented

Every ask to the owner uses this shape, in plain words and no jargon:

1. The decision in one sentence.
2. Our recommendation, and the one-line reason.
3. The options, each with: what it means in practice, what it costs, and what we give up.
4. What the owner must do (often "reply yes", sometimes "create an account"), or "nothing".
5. What happens if they do not answer (the default, and whether work is blocked).

Jargon rule: if a term needs explaining, either explain it in a sentence or do not use it. "Static site generator" becomes "a tool that turns our content files into plain web pages."

### Unknowns are labelled, never dressed as recommendations

If we do not actually know something yet, we say so and mark it "Assumption" or "Not yet known". A recommendation is allowed only when it rests on facts we can name. A decision that depends on things not yet settled (for example the site framework before the content model exists) is marked Deferred, with the questions that must be answered first. Claims about prices, limits, versions or availability are marked "to verify" until checked. If the owner or an auditor finds an overreach, it is corrected in the document, not just in chat.

### Where decisions are recorded

Decisions live in the repo as short records in `docs/decisions/`, one file each, numbered (`0001-site-framework.md`). Each has: the decision, the date, who decided (the owner or "autonomous"), the alternatives we considered, and the reason. This makes it impossible for a decision to hide inside a plan, which happened once in the M365 project (an architecture plan proposed a framework without explaining the choice). A PR that makes a "tell after" or "ask first" decision must link its decision record, or it is sent back.

## 4. Where state lives (the board)

One place for status, so nobody has to ask. The owner uses the board mainly as an overview for themselves, and agents use it to see what is left and pick up the next item. Both needs are covered below.

### What the existing board teaches

The owner's board for an earlier project is a custom web app, built over weeks, that reads plain markdown notes (Backlog, Waiting, Board) and shows them as views: Today, Lanes, Map, Graph, Gates, usage pace and more. Its key idea is worth keeping: the board is a view, never a second list. The notes are the truth. Its cost is also clear: its own README is about 90 KB, it needs a generator, a worker, tests and its own maintenance, and lanes spend effort on the board as well as the product.

### Options compared

| Option | How customizable | How agents pick up work | Upkeep | Verdict |
| --- | --- | --- | --- | --- |
| GitHub Issues plus a GitHub Project | Medium. Custom fields (priority, size, area, status), table, board and roadmap views, filters, grouping, automations that move cards when a PR opens or merges | Very good. `gh issue list --label ready` gives the next item; assigning an issue is the claim; a PR that says "closes #12" links itself; CI status and reviews are attached automatically | None. GitHub runs it | Recommended to start |
| Custom board like the earlier project's | Unlimited | Good, but claims, PR links and lane status had to be built by hand | High. A project of its own | Not now. Possible later as a thin view |
| Markdown backlog file in the repo (`BACKLOG.md`) | Low in the file, high if a viewer is built on top | Good: agents read and edit text; merges can conflict when many lanes edit one file | Low | Fine as a fallback, weaker with parallel lanes |
| Obsidian vault | High for a person | Weak: not designed for several agents writing at once | Sync work | Keep for the owner's own notes, not for the agents |

### Recommendation and how it works as an autonomous thing

Use GitHub Issues and a GitHub Project as the single source of truth. Why: it removes the biggest cost of the old board (building and maintaining the board itself) and gives agents what they need natively. The customization is less than the owner's current board, but it is enough for an overview, and richer views can be added later by a lane (see below) if the plain ones feel thin.

The pull loop:

1. Items are Issues with fields: Status (Backlog, Ready, In progress, In review, Done), Priority (a number, lower first), Size (S, M, L), Area, and optional "blocked by".
2. Only the coordinator or planner promotes an item to Ready, and only when it has a clear definition of done. That keeps lanes from inventing work.
3. A free lane takes the lowest-numbered Ready item that is not blocked, assigns itself (this is the claim), and opens a draft PR that says "closes #N". Status moves to In progress by automation.
4. A claim with no commits and no PR activity for 24 hours is flagged as stale by the planner, who releases or restarts it. (Borrowed from the existing board's stale-claim check.) For unattended workers (section 6, "Unattended mode") the limit is 3 hours, set as `stale_hours` in the control issue, because a stopped session must not hold a task overnight.
5. When the PR merges, the item closes and the lane pulls the next one, up to the limits in section 6.
6. Items that need the owner carry the label `needs-owner` and the coordinator lists them, with a recommendation, in the next status note. That is the "Your move" list of the old board.

The owner's overview: the Project's board and table views on a phone or laptop, plus the coordinator's short status note. If the plain views are not enough, a later low-priority item can add a small read-only page (for example Today, Lanes, and a usage-pace bar like the old one) that reads GitHub's data. We do not copy that board's code; it is built around that project's gates, notes and people.

Decisions go in `docs/decisions/`; plans and specs in `docs/`; handovers inside PRs.

## 5. Pull requests, tests, CI, and merging

### Principles

- Small PRs, one item each.
- Nobody pushes work that is not green locally.
- Main is always green. If it is red, fixing it is the only priority (stop the line).
- Nothing merges without a reviewer who did not write it, and the review is recorded on the PR (see "Who merges and how a review is recorded").
- Merging is automatic once the checks pass (see "Merge automation and self-repair"). Major releases are the owner's.

### Preflight before every push

A single command, `npm run preflight` (or equivalent), that a lane must run and pass before pushing. It runs the same checks CI runs. Not built yet: a hook that blocks `git push` unless a fresh pass is recorded for the current commit. Until it exists, running preflight is a rule agents follow, not something the system enforces. Initial contents, kept small:

1. Content validation: structured content against its schema.
2. Formatting and lint for the JavaScript.
3. Unit tests for the engine.
4. A build of the site, once the framework is chosen.
5. A link and asset check.

Add a check only when a real failure shows it is needed. This is the lesson from the report: most pain was repeated failures from checks that ran only in CI.

### CI

GitHub Actions on every PR and on main, running the same preflight in a clean environment, so "works on my machine" is impossible. Keep it under a few minutes; slow CI makes agents batch their work badly.

Expect to need, in order: validate and test; build; a browser smoke test (Playwright is available in the cloud sessions) that loads the main pages and checks they work; later, visual checks.

### Review

- Every code PR gets an independent Auditor review with findings listed by severity, a fix pass, then a short delta review of only the fixes.
- Content PRs get a factual audit: every technical claim checked against its primary source, with the source linked. In the M365 project that means Microsoft documentation, because wrong admin advice is the worst failure a learning site can have.
- Docs-only PRs get a light review. It is still recorded with the same `Review by <name>: pass at <full head sha>` comment; only the depth is lighter.

### Merge automation and self-repair

The owner's call: this is not a risky project, so merging is automatic as long as the project can fix its own mistakes. Major releases stay with the owner for now.

How it works:

1. When a PR has passing CI, a passing review by a different session (a convention plus a name check, not proof of independence; decision `0006-reviewer-name-check.md`), and an up-to-date branch, the merge bot merges it (see "Who merges and how a review is recorded"). The agent that finished the work adds the label `ready-to-merge`; it does not merge. Nobody asks the owner. This is the owner's standing approval for routine merges, given in the M365 project thread on 2026-12-03 (decision `0002-merge-bot.md`). Status: built, live proof pending (see the decision record).
2. Nothing merges without those three things. "Automatic" means no human click, not no checks.
3. After every merge, the checks run again on main. This is what makes self-repair possible.
4. Self-repair (not built yet: the sentinel is planned, see section 6; Assumption: until then the planner or coordinator looks at main's CI after each merge by hand): if main goes red, the most recent merge is reverted, because a revert is safe and fast, then a fix PR is opened for the real cause. Merges pause until main is green. The reverted change is re-attempted by its lane with the failure in hand.
5. Anything a lane breaks and cannot fix after three attempts is escalated to the coordinator, then to the owner only if it needs a decision.

What stays with the owner:

- Major releases: any tagged release, any change that makes something visible beyond the private preview, and the launch itself. (Changes to this operating model are no longer on this list: since 3 Dec 2026 they go through the same independent review and the bot, see decision `0004-keep-only-the-guardrails.md`.)
- Defined plainly: a "major release" is a version tag that anyone outside the project could see or use. Everyday merges to main are not releases.
- Ask-first items from section 3 still apply (new accounts, spending, DNS, going public).
- The merge bot enforces the part it can see: it refuses to merge a PR that changes a guardrail path, or that carries the label `needs-owner`, `major-release` or `hold`. The owner merges those by hand. Since 3 Dec 2026 (decision `0004-keep-only-the-guardrails.md`) the guardrail paths are: the folders `.github/workflows/`, `.github/actions/` and `.claude/` (a new workflow file could switch the bot off), the secret scan (scanner and allow list), the autopilot stop and control logic, and the control issue guard, plus whatever a project adds to keep those from being switched off (M365 also lists preflight, the scanner tests and the whole folder `docs/autopilot/`). The operating model and `CLAUDE.md` are merged by the bot after an independent review pass like everything else. Each caller passes its list as `protected-paths`. A label cannot count as his approval, because every agent and the owner act under the same GitHub login, so GitHub cannot tell who added it.

Rollout of trust, kept short: start with auto-merge for docs and content on day one. Turn it on for code once preflight and CI exist and have run clean for a few PRs. This is a quick switch, not a long wait.

Availability caveat: branch protection and GitHub's own auto-merge on a private repo depend on the GitHub plan. On Free (the owner's plan) they are not relied on. The merge bot (a GitHub Action, so it needs no paid feature) does the same job. If the bot is broken or not installed in a project, the planner performs the merge by hand after the same checks, with the same self-repair.

A merge made with the Actions token does not start the push workflows on main (GitHub's documented rule, to verify in our own first run). So after each merge the bot starts the project's CI on main by hand, which keeps "checks run again on main after every merge" true.

The report's "merge train" (merging a queue in order, each rebuilt on the last) matters once more than about three PRs queue at once. The bot merges one PR at a time. When it merges a PR, every other labelled PR becomes "behind main" and must be updated and re-reviewed, because the review names the exact sha. That is the price of the sha rule, and it is cheap while few PRs overlap. GitHub's merge queue does this natively where available.

### Branch cleanup

Branches whose pull request was merged and that have no open PR are deleted automatically, and any agent or planner may delete them by hand. Unmerged work is never deleted by an agent: stale ones are listed for the planner. Details and the scheduled job: `docs/actions-and-branches.md`.

### CI minutes

Private repos on GitHub Free get a limited monthly allowance of Actions minutes. Keep CI lean (the fast preflight), run slow checks only when they matter, and check usage when adding heavy checks. Numbers and options: `docs/actions-and-branches.md`.

### Stop the line

If main's CI is red: the planner starts exactly one lane whose only job is to make main green, no new feature lanes start, and waiting PRs are rebased after the fix merges. Raising a threshold to get past a failure is not a fix and needs a written reason in the PR.

### Who merges and how a review is recorded

Why this exists: in the first batch of M365 PRs (#5, #23, #31, #39, #41, #42) and claude-workspace PR 1, none had a recorded review and all showed as merged by the owner's own GitHub login, because agents act under it. GitHub could not tell who reviewed or merged. So:

- **The merger is the merge bot** (`.github/workflows/merge-bot.yml`, reusable, called by each project), which merges with the Actions token and so shows up as `github-actions[bot]`, a different actor from the PR's author. The author of a PR never merges it, and agents do not merge by hand: they add the label `ready-to-merge` once their own work is done. The owner is not the merger and is not asked for routine merges. If the bot is not installed or is broken, the planner, or the coordinator while no planner session exists, merges by hand after the same checks (this was the rule before the bot).
- **The review is one standard comment on the PR**, posted by the auditor (a different session from the author), in this exact shape: `Review by <reviewer session or agent name>: pass at <full head sha>. Findings: none open.` or `Review by <reviewer session or agent name>: not yet at <full head sha>. Findings: <list>.` Any new push makes an earlier "pass" stale, because the sha no longer matches. That includes "update branch" or a rebase, so the review is repeated after one.
- **Independence rests on trust, not proof.** Every agent posts under the same GitHub login, so the name in the comment is a claim, not evidence. The reviewer should put an id of its own in the name (a `session_...` id, or a self-made `rv_` plus 24 hex digits when it cannot see a different session id, decision 0009), so it can be compared with the author's. The bot refuses a pass whose name contains a session id found in the PR text, title, branch name or commit messages and names (the author's), and a reviewer id must have the exact shape of a real one (`session_01` plus 22 characters, or `rv_` plus 24 or more hex digits, decision 0013), and ignores review comments from people outside the repo. That catches an author reviewing itself by accident. It does not stop an author who writes a made-up reviewer name on purpose, and nothing on the Free plan can.
- **Before merging, the bot checks these things and says so in a one line comment**: CI is green on the head sha (and at least one check has run), a `Review by <name>: pass` comment names that same sha with no later "not yet" for it, and the branch is up to date with main. It also refuses drafts, merge conflicts, and the ask-first cases listed under "What stays with the owner". It merges with the head sha pinned, so a push that lands during the merge makes GitHub refuse instead of merging unreviewed code. If anything is missing it does not merge and says what, once, on the PR.
- **The bot runs from the default branch** (triggers `issue_comment`, `workflow_run`, `schedule` and `workflow_dispatch`, never `pull_request` or `pull_request_target`, decision 0008), never from the PR's own copy, so a PR cannot rewrite the bot's own rules. It never runs code from a PR. A PR can still change what CI checks (for example `scripts/preflight.sh`), which the bot cannot see, so reviewers must read such changes closely.
- GitHub's own auto-merge stays off: the bot is the single path to a merge.
- This is still a convention plus automation, not enforcement: on the Free plan GitHub will let anyone with access merge by hand around the bot (M365 issue #46 is the earlier ask for a CI check; the bot covers it). Details, limits and setup: decision `0002-merge-bot.md` and `docs/adopting.md`, section 5.

### Branches and PRs

- Branch names: `lane/<card-number>-<short-name>` where we choose them. Cloud project threads are forced to `claude/project-thread-<id>`, which is fine; branch cleanup treats both prefixes the same.
- Draft PR opened right after the first green local commit, with a checklist of remaining steps. Marked ready only when everything is done.
- PR template (copy `templates/PULL_REQUEST_TEMPLATE.md`) with: what and why in plain words, link to the card and any decision record, how it was checked, anything the owner must do.
- Main is protected as far as the GitHub plan allows. The owner is on GitHub Free, where private repos cannot enforce branch protection or required checks (M365 decision 0003; the plan limit itself is to verify). So the rule is kept by discipline plus the merge bot: no direct pushes to main, no force pushes, and merges go through the bot, which merges only after CI, an independent review and an up to date branch. On a paid plan, turn the same rules into repo settings.

## 6. Self-continuing work, within limits

Goal: work continues while the owner is away, without running away.

### Mechanisms

- Backlog pull: when a lane finishes, the planner assigns the next Ready card. The planner never launches more lanes than the limits below.
- Scheduled runs (routines): a recurring task can start an agent in a fresh session on a schedule. Verified on 3 Dec 2026: such tasks can be created from a project, and the platform says each run starts a new thread there. Not yet known until the first run: that a run really starts in this project. Used for unattended mode below.
- Sentinel (not built yet, M365 issue #26): a small scheduled job that watches main, and if it goes red, opens a fix PR or alerts. Not needed until CI exists and has failed once.
- Handover: every lane keeps a short `HANDOVER.md` in its PR (branch, head commit, phases done, next exact command, known problems). If a lane is near its context limit it stops at the next phase boundary, pushes, makes sure a PR exists, and finishes the handover. A successor starts from that file alone.

### Limits (the guard rails)

| Limit | Default | Reason |
| --- | --- | --- |
| Concurrent lanes | 3 | Keeps review capacity and usage in balance |
| Concurrent project threads (the owner, 3 Dec 2026) | 5: one autopilot owner, up to two reviewers (the second only when the review queue needs it), two working threads | Raised from 4 for review capacity. The hourly scheduled autopilot sessions (`max_workers` in the control issue) are counted separately. Assumption: the platform has no lower cap, Not yet known |
| Lane context | Stop new work at roughly 60 percent of the budget | Lanes lost work by running out before opening a PR |
| Retries on one CI failure | 3, then stop and escalate | Prevents loops that burn usage |
| New dependencies, accounts, connectors | Never unattended | Ask-first tier |
| Anything public, any spend | Never unattended | Ask-first tier |
| Unattended window | Planner pauses and reports when the weekly usage budget is 80 percent spent | Section 7 |

### Unattended mode (autopilot)

Added 3 Dec 2026 at the owner's request. Full design and the facts it rests on: `docs/unattended-operation.md`. In short:

- A planner, worker slots and a reviewer run as scheduled tasks, each in a fresh session. State lives on GitHub, never in a session.
- A pinned control issue in the project holds the owner's settings: `autopilot: on|off`, `max_workers`, `active_areas`, `review_queue_limit`, `stale_hours`, `stop_after`. Only the owner edits those lines. Setting `autopilot: off` is the stop switch. It replaces the weekly 80 percent pause above while we cannot read the weekly usage figure: `stop_after` is the guard, set by the owner.
- The planner assigns work. Workers do not choose freely. Order: red main, reviews, re-checking sources that changed, tasks in active areas, at most one trial, housekeeping.
- Back pressure: when more PRs wait for review than `review_queue_limit`, no new task is promoted.
- Workers never stop to ask. They write a run report with findings. The planner sorts findings by the tiers in section 3 and sends the owner one short daily brief with at most three decisions.
- Auto merge by the merge bot covers docs and content in unattended mode. Code joins it once preflight and CI have run clean for several PRs. The bot does not enforce this split. The split is the intent, and the M365 reviewer playbook enforces it only partly today: it holds changes to the control plane list and to the engine, validator and tests (`js/`, `content/validate.py`, `tests/`) by labelling them `needs-owner` instead of `ready-to-merge`. Anything else in code is not yet caught.
- The autopilot playbooks and the board snapshot script (in M365: `docs/autopilot/`, `scripts/autopilot/`) are on the hand merge list in M365, because the stop and control rules live in them. The merge bot refuses the list, and the reviewer playbook repeats it as a second lock.
- Everything in the ask-first tier stays out of unattended runs.

A self-continuing workflow must always be able to say, in plain words, "what I did, what I am waiting for, and what I will do next", on the board.

## 7. Usage management on a subscription

Usage limits may apply. Spare capacity changes priorities, not the rules.

What we do:

- Spend heavy usage where it compounds: research, content, core code, and the tests and checks that protect them. Avoid spending it on infrastructure polish.
- Model tiers: strongest model for coordination and audits, mid model for lanes, cheapest for reading and searching. Reading is the biggest silent cost, so explorers are cheap subagents that return a short summary.
- Keep lanes small and focused so a failure wastes little.
- Track it: the coordinator reads the usage figures that Claude Code exposes, and notes them in the weekly status. If usage tools are unavailable, we record sessions started and PRs delivered as a proxy.
- Burn plan for this week: aim to leave a working, reviewed base, not a pile of half-done lanes. Prefer fewer lanes that finish over many that stall.

### Thread handover (the owner, 3 Dec 2026)

Starting a thread costs usage, and a thread that runs for a long time gets slow and expensive to keep going. So a long-lived thread (a reviewer, an autopilot owner, a coordinator-style thread) hands over to a fresh successor when the first of these happens:

- it has done 10 to 15 jobs, a job being one review or one task, so nearer 10 for large ones and nearer 15 for small ones;
- its context is compacted for the first time;
- the day ends (a backstop, so nothing runs for days).

How: the thread writes a handover (state, what is in flight, open risks, the next checks it owes) and sends it to the coordinator, who starts the successor. The old thread then ends. Task threads are not long-lived: they end when their task is done, with no handover.

Assumption: "10 to 15 jobs" and "end of day" are starting values. Revisit on Saturday 5 Dec 2026, when the first week of use can be reviewed.

Not decided and not assumed: exact limits on the owner's plan. The coordinator should check and record them in the decision log.

## 8. Connectors, plugins, MCP servers, skills

Principle: add only what removes a recurring pain. Each addition is more to maintain and more access to grant.

| Item | Use | Status |
| --- | --- | --- |
| GitHub connection | Issues, PRs, CI, board | In place |
| Browser (built-in or Playwright) | Verifying the product actually works in a browser | Available |
| Artifacts / Docs | Presenting plans and previews to the owner | Available |
| Skills (project-level) | Encode repeatable workflows. Built in the `workspace` plugin: `ship-lane` (implement, preflight, draft PR, review, hand back), `handover`, `present-decision`, plus agents `auditor` and `reader`. Not built yet: `preflight`, `content-audit`. Cloud project threads cannot load the plugin (see adopting.md), so for them these are written guidance only | Partly built |
| Hooks | Block `git push` without fresh preflight; block `sed -i` and scripted edits to source; format on edit | Not built yet. None exist in m365 or claude-workspace (checked 2026-12-03; other repos not checked) |
| Obsidian connector | Board | Not recommended (section 4) |
| Extra MCP servers or plugins | Only when a lane repeatedly does a manual step that a tool would remove | Ask-first; revisit monthly |

CLAUDE.md in the repo carries the standing rules every lane reads: Edit tool only for source changes, open a draft PR early, run preflight before pushing, use Reader subagents for broad exploration, never merge, link the decision record.

