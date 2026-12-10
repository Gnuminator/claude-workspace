# Backlog shape and unattended operation (shared design)

Status: proposal for the owner, written 3 Dec 2026, extended the same day after his reply (information flow, assignment, engineering organization view). Nothing here is switched on. The owner decided: no overnight runs and no building yet. Fundamentals come first, through Saturday 5 Dec, until he and we agree they are in place. This PR stays a draft for sparring. Changes to `operating-model.md` and `board.md` that this design needs are listed in section 6 and are ask-first. Decision record: `docs/decisions/0003-unattended-operation.md`.

Labels used: **Verified** (seen in this session on 3 Dec 2026), **Assumption** (believed, not checked), **Not yet known** (needs a test or an answer).

## 0. The short version

1. The backlog has three levels: an **epic** per product area, an **area** issue per subsection, and **task** issues that are one PR each. Epics and area stubs exist early. Task issues are written by the planner only when an area becomes active. We do not write 500 tasks up front, because they go stale and nobody can keep them ordered.
2. Overnight work runs as a small set of **scheduled tasks** in the cloud: one planner, a few worker slots, one reviewer. State lives on GitHub (the board, draft PRs, a pinned control issue), never in a session's memory. So a session dying, or the usage limit hitting, loses at most one task's progress, and the next hourly tick carries on.
3. Housekeeping that needs no model (releasing stale claims, merging, status line, backups) runs in **GitHub Actions**, which keeps working when the Claude limit is hit.
4. Burn hard on **verified work**, not on volume. The bottleneck is review and audit, so the planner stops creating new tasks when the review queue is long.
5. Information flows back in one shape: every worker leaves a structured run report, the planner sorts the findings by the decision tiers and acts on the routine ones, and the owner gets one short daily brief with only the few real decisions (section 3.7). The planner hands out work by fixed rules, not by whim (section 3.8).
6. The owner manages, Claude does everything else. Section 3.9 maps that to roles and shows which roles do not exist yet.

## 1. What the platform can do, checked

| Fact | Status | Evidence or note |
| --- | --- | --- |
| A recurring scheduled task that starts a fresh session each run can be created from this project, hourly | Verified | Created and deleted a probe task on 3 Dec 14:38 UTC. It was accepted and enabled. Nothing has fired yet, so whether a run really starts is Verified only for the older job below |
| Fresh session per run works unattended on this account, with a chosen model, and can push a phone notification | Verified | An existing morning summary task last ran on 3 Dec and succeeded |
| Each run starts a new thread in this project, sees none of our conversation, gets the project's own settings and connectors | Verified | Note returned by `get_session` |
| The coordinator was told "scheduled tasks are disabled in settings" | Contradicted | Creation worked. Whether a run is blocked by a setting is **Not yet known** until the first run. First step is a harmless dry run tick |
| Minimum interval is one hour | Assumption | Tool text says "normally hourly, some projects allow shorter". The coordinator reported 60 minutes |
| A session can read its own five hour limit state and reset time | Verified | `get_session` shows `rate_limit_info`: status `allowed`, with a reset time |
| A session can read the percentage used, or the weekly limit | Not yet known | Only status and reset time were shown for the five hour window. No weekly field seen |
| What a session does when the limit hits mid task (error, wait, or end) | Not yet known | Design assumes the worst: it stops without warning |
| `list_sessions` shows sessions started by scheduled tasks | Contradicted | Its description says trigger fired runs are not included. So the planner cannot use it to find dead workers. It uses time since last activity instead (section 3.4) |
| One session can start other sessions | Partly | Project threads can only be started by the coordinator. A scheduled session could create one shot scheduled tasks as workers (option B below). Whether that works from inside a fired session is **Not yet known** |
| Scheduled tasks can use connectors such as the Learn MCP | Verified, with a catch | Connectors must be named on each task. Tasks that name none get none. Needs the owner's OK per connector |
| Number of scheduled tasks allowed, and concurrent sessions allowed | Not yet known | Probe before relying on more than about six tasks |
| Merge bot exists | Not yet | claude-workspace PR 4 and m365 PR 66 are open. Both need the owner's merge (they change workflows) |
| Plugins and skills load in scheduled sessions | Assumption: no | `adopting.md` says cloud project threads do not load plugins. So prompts must point at files in the repo, not at skills |

## 2. Backlog decomposition

### 2.1 Where we are today

m365 has about 50 open items. 19 are `status:ready`. Items #56 to #65 are the first trials for the knowledge base (endpoint management slice). Nothing is an epic or area yet, and several older items are sized L, which does not fit one session.

### 2.2 The three levels

| Level | Example | Size | Created | Closed by |
| --- | --- | --- | --- | --- |
| Epic | Endpoint management knowledge base | A product area. Lives for weeks | By the coordinator, once per slice | Coordinator, when coverage target is met |
| Area | Intune: device compliance policies | One subsection of the product. Dozens of tasks over time, usually 6 to 15 | As **stubs** early (title, scope, source pointer). Fully written when activated | Planner, when its tasks are all closed and its coverage number is updated |
| Task | Draft knowledge pages for compliance policy settings, Windows | One PR, one session, size S or M | By the planner, **only when its area is active** | The merged PR (`Closes #N`) |

Answer to "one item for all of Intune, or 50 items": neither. One epic for the area, about 40 to 60 area stubs (Assumption: counted from the Learn table of contents for Intune and Defender for Endpoint, not yet counted, issues #57 and #62 do that), and tasks only for the areas being worked on.

Why stubs now but tasks later:

- Area stubs come from Microsoft's own table of contents, which changes slowly, so they stay valid. They give us a real count and a coverage meter.
- Tasks depend on what the previous tasks found (a source turned out thin, a topic is better split). Written early they go stale. Written just in time they are right.
- At any moment there are about 20 to 40 open task issues, not hundreds. Over a month the closed count can pass 500. The owner's "500 backlog items" will exist as history, not as a list someone must keep in order.

### 2.3 What an area goes through

Every area runs the same pipeline. Each step is one or more tasks. Collect and extract are mostly scripts, so they are cheap.

| Step | What a task does | Checked by |
| --- | --- | --- |
| 1 Collect | Pin sources (docs repo path plus commit sha), list pages, store the inventory | Script: counts match |
| 2 Extract | Pull structured facts from pinned sources, each with its source pin | Script: schema check; sampled by an auditor |
| 3 Draft | Write knowledge pages, 3 to 6 tasks per area, one topic cluster each | Independent audit: each claim against its source |
| 4 Verify | Auditor session checks the batch, sets the trust label | The audit comment |
| 5 Watch | Register the sources with the change collector | Script |
| 6 Account | Update the coverage matrix and close the area | Script |

Not every area needs every step (a pure reference area may skip 3).

### 2.4 Task issue template

The planner writes every task in this shape. A task without all fields is `status:backlog`, never ready.

- **Goal**: one sentence.
- **Inputs**: source paths with pins, earlier issues or files to read.
- **Output**: the files that will exist.
- **Done when**: checkable, for example "schema check passes, every fact has a pin, review comment at head sha".
- **Out of scope**: what a worker must not touch.
- **Depends on**: issue numbers.
- **Verification**: script, auditor, or tenant test.
- **Size**: S or M. L is never ready, it must be split.

Size rule: one session, finished before 60 percent of the context is used (operating model section 6), roughly one reviewable PR. How long S and M really take is **Not yet known**. Each worker records start time, end time and PR size in its handover, and after the first 10 tasks the planner recalibrates.

### 2.5 Labels, priority, dependencies

Existing (board.md): `status:*`, `needs-owner`, `blocked`, `area:*`, `size:S|M|L`, `priority:0..3`.

Proposed additions (ask-first, section 6):

- Title prefixes `Epic:`, `Area:`, `Task:` (and `Decide:`), instead of new labels, so queries can tell levels apart without changing the label set. This is what M365 does in practice.
- Tasks inherit `priority` from their area. The coordinator sets priority on areas only. Nobody orders hundreds of tasks by hand.
- Dependencies stay written as "Depends on #N" in the body. The planner adds `blocked` when a dependency is open and removes it when all are closed.
- A **ready buffer**: the planner keeps ready tasks at twice the number of worker slots, no more. Too few starves workers, too many go stale.
- **Active areas**: at most 2 at a time (set in the control issue). New areas start only when one finishes. This keeps work focused and the board readable.
- **Back pressure**: if more than 6 PRs wait for review, the planner promotes no new tasks until the queue drops.

### 2.6 How a worker picks work

Recommended: the planner assigns, the worker does not choose. Why: GitHub has no atomic claim (Assumption), so two workers starting in the same minute can take the same issue. In this mode a worker's launch prompt says "work on the lowest priority ready task in an active area that is unassigned", and the claim step below catches collisions.

Pick order: lowest `priority`, then the task that unblocks the most others, then oldest.

Claim: assign yourself, swap `status:ready` for `status:in-progress`, comment "claimed by <session link> at <time>". Then re-read the issue. If another claim comment is earlier than yours, back off and pick the next task. The earliest claim comment wins.

### 2.7 Worked example: Intune

Epic: "Endpoint management knowledge base". Areas, as stubs (illustrative, to be replaced by the real count from #62):

Intune enrollment per platform, Autopilot, device compliance, configuration profiles and the settings catalog, app management, update management, endpoint security policies, role based access and scope tags, remote actions, reporting; Defender for Endpoint onboarding, attack surface reduction, detection and response, vulnerability management, device groups.

Activate "Intune: device compliance". The planner writes about 8 tasks: collect compliance docs and Graph schema, extract settings per platform (Windows, iOS and iPadOS, Android, macOS), draft pages for noncompliance actions, grace periods and scheduling, the interaction with Conditional Access, then audit, watch, account. Tasks 1 and 2 run in parallel, drafts follow, the audit waits on drafts. Meanwhile "Autopilot" is the second active area.

## 3. Unattended operation

### 3.1 The parts

| Part | Runs where | Cost | Job |
| --- | --- | --- | --- |
| Control issue | GitHub (pinned issue) | none | The owner's remote control, editable from a phone (appendix A) |
| Planner | Scheduled task, fresh session, every 2 hours | small | Writes tasks for active areas, keeps the ready buffer, activates areas, posts the status line, sends the daily digest |
| Worker slots | Scheduled tasks, fresh session, one per slot | the main spend | One task each, ends with a PR labelled for review |
| Reviewer | Scheduled task, different session from any author | medium | Reviews PRs at their head sha, posts the standard review comment, adds `ready-to-merge` |
| Merge bot | GitHub Action (claude-workspace PR 4) | about 1 minute per PR | Merges when CI green, review comment at head sha, branch current. Refuses workflow and operating model changes, those go to the owner |
| Housekeeper | GitHub Action, every 2 hours | about 360 minutes a month if 1 minute a run (Estimate) | Releases stale claims, adds and clears `blocked`, counts review queue, flags red main, weekly export of issues. Needs no model and keeps running when the Claude limit is hit |
| Collectors | GitHub Actions on a schedule | small | Fetch feeds and Learn diffs as plain scripts. No model reads untrusted text with write access (section 3.6) |

Minutes check: housekeeper plus branch cleanup (about 30 to 60 a month) plus CI (170 to 700 a month, see `actions-and-branches.md`) stays under the 2,000 a month on Free, but collectors and a browser test could break that. Watch the figure after a week.

Two ways to start workers:

- **A. Fixed slots (recommended for the first night).** Three worker scheduled tasks, offset by 40 minutes, each every 2 hours. A tick first checks the control issue, the limit state and the number of `status:in-progress` issues. If at the cap or nothing is ready it ends at once. Every piece of this is Verified except the first real run. Cost: an empty tick still starts a session (size **Not yet known**, measure on the first night).
- **B. Planner spawns workers.** The planner creates one shot scheduled tasks, one per task to run. Sessions only exist when there is work, so no empty ticks. **Not yet known** whether a fired session may do that. Try it on the second night, switch if it works.

Tick threads appear in the project. Every tick that has nothing to report ends by resolving its own thread so the owner's list stays clean (resolved threads are hidden from the person).

### 3.2 Planner tick

1. Read the control issue. If `autopilot: off` or past `stop_after`, post one line and end.
2. Read the board with the tick script (not built, issue "autopilot tick script"): ready, in progress, in review, blocked, stale, red main.
3. Red main: no new tasks. Make sure exactly one fix task is ready and top priority. End.
4. Review queue above 6: no new tasks. End.
5. For each active area where ready tasks are fewer than twice the worker slots, write the next tasks from the area issue, in the template, and mark them ready. If an area has no open tasks left, run its Account step and activate the next area by priority.
6. Move items that need the owner to `needs-owner` with a recommendation.
7. Post one status line on the control issue: what finished, what is running, what is next, what waits for the owner.
8. At the digest time (09:10 local time, the daily brief time) send one phone notification with the same line. An existing morning task already does this, so the pattern is Verified.

### 3.3 Worker tick

1. Read the control issue and `rate_limit_info` from `get_session`. If off, over the cap, or the limit state is not `allowed`, end.
2. Pick and claim a task (section 2.6). None, end.
3. Follow `ship-lane`. Draft PR within the first 20 minutes, commit and push at every phase boundary, comment a heartbeat on the issue at least hourly (this is what the housekeeper reads), stop new work at 60 percent of context.
4. Finish: preflight, update `HANDOVER.md`, mark the PR ready, swap to `status:in-review`.
5. End. Never merge, never touch anything outside the task, never start a second task.

Edit tool only for source changes. Ask-first items are never done unattended: new accounts, connectors, spend, anything public, operating model edits.

### 3.4 Stopping safely and resuming

What happens when a limit hits is **Not yet known**, so everything is built to survive an abrupt stop:

- All state is on GitHub, pushed at every phase boundary. A dead session leaves a draft PR and a handover file at most one phase behind.
- A claim with no heartbeat, commit or PR activity for **3 hours** is released by the housekeeper: it removes the assignee, swaps back to `status:ready`, and comments with the branch to continue. (The operating model says 24 hours. That is too slow overnight, see section 6.) A new worker continues from the existing branch.
- Five hour window: a worker that sees a non `allowed` state at the start ends. Ticks keep firing every 2 hours, so work restarts within 2 hours after the reset with no manual step. Resume needs nothing explicit, because ticks are the resume mechanism.
- Weekly limit: **Not yet known** how to read it. Until we can, the guard is calendar based (section 4), set by the owner in `stop_after`, plus the tally in the run log (sessions started per day).
- If the account is paused, `list_triggers` shows a `suspension_reason` such as `subscription_paused` that lifts on its own (tool text). The planner reads it and reports.

### 3.5 What the owner must do or enable

| Step | Who | When |
| --- | --- | --- |
| Merge claude-workspace PR 4, then m365 PR 66, both with "Create a merge commit" (they change workflows so the bot refuses them) | The owner | Before the first unattended night, or merges stay manual |
| Check Settings, Scheduled tasks for this project is not blocked. Creation worked for me, so it may already be fine | The owner | Before approving D1 |
| Approve D1 to D4 in the decision file | The owner | Tonight |
| Click "Automatically delete head branches" per repo (already pending) | The owner | Whenever |

Everything else (control issue, scheduled tasks, prompts, tick script, housekeeper) is built by us after the go.

### 3.6 Risks and guards

| Risk | Guard |
| --- | --- |
| Runaway: retry loops, endless PRs | Max 3 CI fix tries, then escalate (operating model). Hard cap on workers. `autopilot: off` and `stop_after` in the control issue. Workers check them at the start of a task |
| Pile of unaudited content | Back pressure at 6 waiting PRs. Content carries a trust label. Repo stays private, so wrong text is not yet public |
| Wrong admin advice merged overnight | Audit step, claims checked against pinned sources, trust label `AI checked` not `verified` until tenant tested. Auto merge covers docs and content only until code CI has run clean |
| Prompt injection from feeds, Reddit, docs text | Collectors are plain scripts. A model that reads untrusted text gets no write tools beyond editing one candidate file. Candidates are promoted by a different session |
| Secrets | Scheduled sessions act under the owner's GitHub login, so a session can do anything he can. No secrets in repos or prompts. No tenant credentials in sessions. The demo tenant stays out of unattended runs |
| Threads clutter | Idle ticks resolve themselves |
| Our own CI minutes | Housekeeper every 2 hours, not hourly. Check usage after a week |

### 3.7 How information flows back

Problem to avoid: the owner wakes up to 500 lines of questions. Rule: **nothing reaches the owner unless it is a decision only he can make, or a warning.** Everything else is sorted and handled further down.

**Step 1, the run report.** Every worker and reviewer ends with one comment on its task issue in a fixed shape, so a script and the planner can read it. A comment, not a shared file, because parallel PRs editing one log file would conflict.

```
## Run report
session: <link>   task: #N   result: done | partial | blocked | abandoned
minutes: N   pr: #N   changed lines: N
findings:
- kind: routine | discovery | contradiction | question | risk
  text: what was found, one or two sentences
  evidence: link or path
  proposed: what the worker would do about it
```

A worker never stops to ask. It writes the finding, picks the safe default, and, if blocked, parks the task and ends. Work that waits on a decision is `blocked`, and the planner starts something else.

**Step 2, the planner sorts findings** using the three decision tiers that already exist in `operating-model.md`:

| Kind | Example | What the planner does | Reaches the owner as |
| --- | --- | --- | --- |
| routine | A source page moved, a naming mismatch, a typo, a missing field | Makes or queues the fix by rule (autonomous tier) | A count only |
| discovery | A new area is needed, a topic should be split, a better source exists | Adds or edits an area stub or task (tell after tier) | One line in the daily brief |
| contradiction | Two sources disagree, or a feature works differently from the docs | Marks the fact `disputed`, queues a verification task | One line, and a decision only if resolving it needs his tenant or a risky test |
| question | Direction, audience, spend, public, personal details, new account, operating model change | Ask-first tier. Merges duplicates, writes one decision issue with options, a recommendation, a default and a deadline | A decision, at most three a day |
| risk | A secret in a file, prompt injection seen, red main that will not heal, a limit hit | Escalates now | A warning at the top of the brief |

Duplicates are merged: if five workers hit the same ambiguity it is one decision, with the five task links.

**Step 3, the daily brief.** One phone push and the same text as a comment on the control issue, at one fixed time (09:10 local time, the daily brief time; an existing morning task uses 09:00, Verified there). Fixed shape, under 120 words:

1. Warnings, if any, first.
2. Done since yesterday: counts and the three best items.
3. Running now and what is next.
4. Needs you: at most three decisions, each with the recommendation, answerable with "yes" or "no". If more than three wait, the planner shows the three most costly to delay and the rest wait for the next day.
5. Numbers: coverage count, share verified, PRs merged, sessions used.

A script assembles the numbers from GitHub. The model writes only the prose lines. A longer weekly note on the board carries the discoveries and the numbers in full for anyone who wants to look. The "Your move" list of the board (`needs-owner`) is the same queue, so nothing exists in two places.

If the owner does not answer, the stated default applies only when it is reversible (operating model, "How a decision is presented"). Otherwise the item stays parked and the brief shows how long it has waited.

**Step 4, learning.** Once a week the planner reads the run reports as a whole: which tasks took longer than their size, which finding kinds repeat, where workers got blocked, what reviews rejected. Output: proposals to change a task template, an area scope or a rule, and the size calibration. Rule and operating model changes stay ask-first. Durable facts the owner has confirmed go to project memory.

### 3.8 How the planner decides what each worker does

Workers do not choose. The planner fills the board and assigns, by rules that can be read and argued with.

**Inputs the planner reads each tick:** control issue settings, area priorities (set by the owner or the coordinator, never by the planner), free worker slots, the review queue, change events from the collectors, open findings, red main.

**Order of work.** The planner walks this list top to bottom and stops when slots run out:

1. Red main: one fix task, nothing else starts.
2. Reviews waiting: the reviewer slot, always before new building.
3. Change events that touch content already marked verified. Stale wrong content is the worst failure, so re-checking comes before new content.
4. Tasks in active areas, preferring the pipeline step that keeps the next step fed (if drafts are waiting for audit, audit comes before another draft).
5. Trials and spikes, at most one slot at a time.
6. Housekeeping and docs.

**Slots by type.** Each scheduled task has one fixed model, so slots are typed and a task carries the type it needs:

| Slot type | Model tier | Takes |
| --- | --- | --- |
| Builder | Mid | Collect, extract, draft, code, docs |
| Auditor (reviewer) | Strongest | Independent review and fact audits, never its own work |
| Reader | Cheapest | Inventories, link and freshness sweeps, summaries |
| Planner | Mid, small prompt, the tick script does the querying | Planning only |

Default split of four builder slots from Saturday, once we run: one reserved for change events and fixes, two for the active area pipeline, one for trials and platform work. The auditor slot is separate.

**Conflict avoidance.** Parallel PRs that edit the same file cost merge conflicts. Every task lists the paths it touches. The planner does not make two tasks ready in parallel if their paths overlap. Shared generated files (index, coverage matrix) are not edited by workers: a script in CI or the merge bot regenerates them. Not yet built.

**Why the planner assigns and workers do not choose.** There is no atomic claim on GitHub (Assumption) and a worker only sees its own task. The planner sees the whole board. The cost is that the planner is a single point of failure, which is acceptable because it is stateless and restarts every tick.

### 3.9 The engineering organization view

The owner's model is that he manages and Claude does the rest. Mapped to roles:

| Real world role | Here | Status |
| --- | --- | --- |
| Executive, sets direction | The owner | Exists |
| Chief of staff, product owner, talks to the owner | Coordinator | Exists. Owns roadmap proposals and the decision queue |
| Engineering manager | Planner | Designed, not built |
| Engineers | Builder slots | Designed, not built |
| QA, code review, fact audit | Auditor slot | Plugin agent `auditor` exists. `content-audit` skill not built |
| Operations and reliability | Housekeeper, sentinel, collectors | Designed. Sentinel is m365 #26 |
| Editor, technical writer | Nobody. Style, tone and consistency are unowned | Gap |
| Release manager | Nobody. Major releases are the owner's, but there is no checklist | Gap, only matters near launch |
| Security | Nobody. Secrets, tokens, injection (section 3.6) | Gap, m365 access audit issue |
| User research and playtest | The owner himself, later, and AI playtest | Gap, already in the fundamentals map |

The two gaps that matter early are editorial ownership and security. Proposal: give the auditor two extra checklists (style and consistency, secrets and injection) instead of creating new roles.

## 4. Burn plan for this week

**Paused.** The owner decided on 3 Dec to spend Friday and Saturday on fundamentals and not to start overnight runs until we agree we are ready. The table below is the plan for when that happens, with the dates shifting accordingly. The 10 Dec date may no longer be reachable with a long ramp, and that is fine: better to start late and clean than early and wrong.

Times are local time (Assumption). Usage limits can reset on a schedule. What exactly resets, and when, is **Not yet known**.

| Period | Setting | Why |
| --- | --- | --- |
| Now to 18:30 | Nothing unattended. Merge PR 4 and 66, do the planning | Window nearly spent |
| Tonight until the next reset | `max_workers: 1`, reviewer on, planner on. Dry run first | Only part of the week is left, and one night of observation tells us tick cost, whether runs fire, and what a limit hit does. This is a test, not the burn |
| After the weekly reset | `max_workers: 4`, reviewer on, 2 active areas. Raise only if the review queue stays under 6 | Full weekly reset. Reviews and audits, not workers, are the limit |
| After 10 Dec | Back to 3 workers and the 80 percent weekly pause if we can read it | Operating model default |

Push back: running at full speed from Saturday will drain the window faster than we can review. Hitting the five hour limit is fine for burning (it resets and ticks resume), but a pile of unreviewed PRs is wasted usage. That is why back pressure exists.

## 5. Gap list

Gaps beyond what is already in the issues. "Issue" is an m365 issue number when the item is project specific, otherwise the item lives in this repo's docs.

| Area | Gap | Proposed answer | Tracked |
| --- | --- | --- | --- |
| Project | Success measure for the knowledge base: coverage count, share verified, staleness | Three numbers on the digest, from the coverage matrix | M365 #20, #35 |
| Project | Digest format and channel | One line by phone push, a longer weekly note on the board | Planner step 8 |
| Products | Query path for sessions and a friend's tutor | Index file and search script first. A KB MCP server only later, because custom MCP servers in cloud sessions are **Not yet known** | m365 issue (KB query) |
| Products | Mirror size and where it lives. Git may be too small for all of Learn | Measure first. Likely an object store (Cloudflare R2, spend is ask-first) or fetch on demand | #57 |
| Infrastructure | Actions minutes with collectors and housekeeper | Watch after a week, keep each job under a minute | `actions-and-branches.md` |
| Infrastructure | Self-hosted preview and runner | Deferred by earlier decision | Existing |
| Workspace | Backups. Issues are not in git, the memory store and personal notes are outside GitHub | Weekly Action exports issues and labels to a `backup` branch. Repos mirrored to a second private location. Memory notes copied weekly | m365 issue (backups) |
| Workspace | Token and access security | One audit of what a scheduled session can reach (it equals the owner's login), then decide whether to move automation to a bot account | m365 issue (security) |
| Agents | No planner definition, no KB auditor (`content-audit` not built), no triage agent | Write planner and worker as repo files (appendix B). Build `content-audit` before the first audit step | Existing plan |
| Automations | Housekeeper, tick script, sentinel, branch cleanup live, collectors | Build in that order. Sentinel is m365 #26 | #26, #49, #59 |
| Observability | No run log. We cannot see what ran at 3 am | Status line per tick on the control issue, sessions started per day, PRs per day | m365 issue (run log) |
| Cost tracking | No readout of tokens or percent. Only five hour status and reset | Proxy: sessions per day, PRs per day, the owner's own figure noted weekly. Re-check whether a limit field appears | m365 issue (run log) |
| Plugins and skills | Not loaded in cloud project threads | Prompts point at repo files | This doc, appendix B |
| Connectors and MCPs | Learn MCP is on the owner's account, but a scheduled task only gets what is named on it | Grant per task, only after a spot check shows it helps. Not for night one | D5 |
| Review | Independent review is a convention, all agents share the owner's login | Merge bot checks the review comment text and sha. Real separation needs a second GitHub identity (ask-first, cost none) | m365 #46 |
| Discovery | Where new work comes from once the first slice is done | Planner proposes next epics from the coverage matrix and change collector, coordinator confirms with the owner | Later |
| Planning | No velocity data | Record duration and PR size on every task, recalibrate after 10 | Section 2.4 |
| Planner orchestration | Assignment rules, slot types, conflict avoidance, run report parsing are only designed | Section 3.8. Build the tick script, then the planner prompt, then try with one worker | #73, #74 |
| PR pipeline | Stages exist as a convention: draft PR, preflight, CI, review comment, merge, CI again on main. Not enforced: pre push hook and the review comment check are not built. No merge queue on Free, so the bot merges one at a time and PRs must be updated against main | Merge bot (PR 4), review check (#46), push hook. Regenerate shared files in CI, not by hand, to avoid conflicts | #46 |
| CI | Fast preflight only. Browser smoke test would take 3 to 5 minutes a run | Slow checks on main only. Add a check only after a real failure shows the need. Budget is in `actions-and-branches.md` | #9, #51 |
| Build tooling | Site framework deferred. Knowledge base needs generators: schema validation, index, coverage matrix, link check | Plain scripts in the repo, pinned versions, run by preflight and CI. New dependencies are tell after | #38, #58 |
| Performance | Two kinds, neither measured. Product: page weight, search over thousands of pages (client side index size **Not yet known**). Pipeline: time per task, review wait, empty tick cost | Pipeline numbers come free from run reports. Product numbers when the framework trial runs. Preflight stays under a minute | #75, #38 |
| Infrastructure | Cloud session setup is unspecified: node version, network access to MicrosoftDocs repos and feeds (**Not yet known**, trial S1), secrets for any later Graph access | Trial S1 answers the network question. Write the environment setup as a script in the repo, not by clicking | #56 |
| Role of a self-hosted machine | Undecided. Candidates: private preview host, backup target, cache of the mirror, collector host, KB query server, build runner | Recommended: preview host, backup target and mirror cache only. Nothing overnight automation needs may live on that machine, because power and internet at a private site drop. Runner stays rejected (security, `actions-and-branches.md`). A KB server on it needs a public tunnel with login, which is ask-first and **Not yet known** to be reachable from cloud sessions | #29, #30 |
| Source lag | Microsoft's What's new pages can trail a release by weeks. Blogs, Tech Community, Reddit and the roadmap lead them. Relying on What's new alone would make the knowledge base look current when it is not | Treat What's new as a lagging check, not the trigger. Every fact carries a state: documented, announced, observed, disputed. "Observed but not documented" is a first class state and the brief flags it. Leads from blogs and Reddit are verified against Microsoft sources before they change a fact. Graph API changes and, on a production tenant, Message Center are earlier signals | #59, #65 |

## 6. Changes this design needs in the shared rules (ask-first)

1. `board.md`: the 3 hour stale rule for claims made by unattended workers (24 hours stays for interactive threads). Title prefixes are a convention, not a rule change.
2. `operating-model.md` section 6: the new "Unattended mode" subsection (planner, workers, reviewer, control issue as stop switch, back pressure, `stop_after` replacing the weekly 80 percent pause while the figure cannot be read), and the stale rule in section 4.
3. Auto merge of docs and content in unattended mode, code only after CI has run clean (stated in the new subsection).

Applied in this PR on 3 Dec 2026 after the owner asked for the autopilot to run tonight (his message at 17:32 UTC). Changing the operating model is ask-first, so the owner merges this PR by hand.

## Appendix A: control issue

A pinned issue titled "Autopilot control", edited only by the owner (agents never change these lines, they only comment).

```
autopilot: on
max_workers: 1
active_areas: 2
review_queue_limit: 6
stale_hours: 3
stop_after: 2026-12-10T22:00:00+01:00
```

Emergency stop: set `autopilot: off`. Running workers finish their phase and end at the next check. A hard stop is disabling the scheduled tasks in project settings.

## Appendix B: draft prompts (not installed)

Scheduled task prompts stay short and point at files, so behaviour changes through a PR, not by editing the task. Files to add after approval: `docs/autopilot/planner.md`, `worker.md`, `reviewer.md` in each project.

Planner task prompt: "You are the planner for this project. Read docs/autopilot/planner.md in the repo and follow it. Edit tool only for source changes. If nothing needs doing, resolve this thread and end."

Worker task prompt: "You are a worker. Read docs/autopilot/worker.md and follow it for exactly one task, then end. Never merge. Never do ask-first items."

Reviewer task prompt: "You are the reviewer. Read docs/autopilot/reviewer.md. Review PRs that have status:in-review and no review comment at their head sha, using the shared auditor rules. You must not review a PR your own session wrote."
