# Fundamentals map: shared process (claude-workspace)

Written 3 Dec 2026 for the M365 project and meant for any project that adopts this repo (`docs/adopting.md`). It covers the process side: agent roles, content production pipeline patterns, verification, playtesting, self-continuing work, usage and metrics. Project specific areas (rooms, guides, site, hosting) are in the project repo, for M365 `docs/design/fundamentals-map.md` and `docs/design/room-method.md`.

This is a plan. It builds nothing. Labels: **Known** (checked in this repo), **Assumption**, **Not yet known**. Changes to how the operating model works are ask-first, so every item that would change it is listed as a proposal. One change is already applied in the same PR: the push back rule (`docs/operating-model.md`, section 3, decision record `docs/decisions/0001-push-back-rule.md`), which the owner asked for. Everything else in this file is a proposal, not in force. Issue numbers such as #26 and #36 refer to the Gnuminator/m365 repo.

## 1. What exists

Known, from this repo:

| Piece | State |
| --- | --- |
| Operating model | Roles, three decision tiers, decision records, board, PR and merge rules, limits, usage section. Written from a usage report on an earlier code project |
| Board | GitHub issues with status labels and `needs-owner`, pull rule for agents |
| Reusable CI | `preflight.yml`, `branch-cleanup.yml`, `self-check.yml` |
| Plugin `workspace` | Skills: `ship-lane`, `handover`, `present-decision`. Agents: `reader`, `auditor` |
| Issue template | `work-item.md` |
| Access plan | GitHub, least privilege |
| Adoption guide | How another project adopts all of this |

The operating model lists things "to write once the workflow settles": skills `preflight` and `content-audit`, and hooks that block `git push` without a fresh preflight and block `sed -i` on source. None exist yet. Both rules are held today by CLAUDE.md text only.

## 2. What is missing, and why it matters

The model was built for a code project: a mature codebase, tests as truth. A knowledge project like M365 has a different failure mode. The worst failure is not a red build but a confident wrong statement. The process has to put evidence in the middle, and today it does not.

### 2.1 Roles missing from the model

| Role | What it does | Why it is missing today | Suggested tier |
| --- | --- | --- | --- |
| Researcher | Reads sources and returns a fact sheet: each claim with its source link, retrieval date, and a note where sources disagree | `reader` is for code and docs summaries. It has no source discipline and no citation format | Mid, with web access |
| Author | Writes content from a brief and a fact sheet only, not from memory | Covered by "lane worker", but the rule "write only from the fact sheet" is not stated | Mid |
| Auditor (content) | Checks every claim against the cited source, tries to argue against answer keys, checks realism of names, codes and paths, and checks originality | `auditor` says "check every claim against its primary source" in one line, with no ledger and no categories | Strongest, different session |
| Playtester | Plays a room or follows a guide cold, in a persona, and reports confusion, ambiguity and answer leaks. Never sees the answer key. Reports with no fixes | Does not exist | Mid |
| Tenant tester | Follows a guide or recipe in a real tenant, captures evidence. A human at first, an automated browser later | Needs the tenant | Human first |
| Curator | Turns an outside item (blog, Reddit, release note) into a candidate Note with summary and caveat. Never publishes | Idea exists in the content model, no role | Mid |
| Planner (content) | Grooms the backlog, writes briefs, runs batches, owns the coverage report | Planner role exists in general, not for content batches | Strong |
| Sentinel | Watches main and scheduled checks, reverts or opens fix PRs | Described in the model, not built (project issue #26) | Small, scheduled |

Principle that holds for all of them: a role that checks is never the role that wrote. The same session may not author and audit, and a playtester may not see the answer key.

### 2.2 Patterns missing from the model

**Brief first.** Nothing is written before a one page brief exists and has been reviewed. The brief names the learning goal, the sources to start from, the unknowns, and the checks it will face. This is how an agent avoids inventing a plausible thing, and how a reviewer judges a plan and not only a result. Template belongs here as `templates/brief.md`, with project additions.

**Fact sheet.** A researcher produces a sheet of sourced statements. The author may use only what is on it, and flags anything needed that is missing. Any statement without a source is a gap, not a guess. Format proposal, YAML or Markdown table: `id`, `statement`, `source url`, `retrieved`, `quote or paraphrase`, `confidence` (Known, Assumption, Not yet known).

**Claim ledger.** The author lists every technical statement in the item and ties each to a fact sheet entry or a test. The auditor marks each supported, partly supported or unsupported. A ledger can be short. Its value is that a missing source is visible.

**Playtest.** A cold run by someone who did not write it, in a stated persona, with a log. Output: where they got stuck, what was ambiguous, what they guessed. AI playtests measure clarity, not human time. Both kinds use the same log format so they can be compared. Calibration of any estimate comes from human logs only.

**Calibration loop.** Any number we publish (a time estimate, a difficulty label, a review interval) starts as a labelled formula and is replaced by measured data after enough samples. A decision file records every re-fit.

**Trust record travels with the item.** Who checked what, when, and how. Specified for M365 in its content model. The pattern generalises: no item is "done" without it.

**Finding severity.** One scale used by every auditor: blocking (wrong or harmful), should fix, nit. For content, wrong advice that can lock admins out or delete data is always blocking.

**Originality check.** When a project is inspired by an existing site, the audit includes a line naming the closest existing item and how ours differs in substance. Names changed is not a difference.

### 2.3 Skills to add to the plugin

All small, each one page. Proposed names and what each encodes.

| Skill | Encodes |
| --- | --- |
| `write-brief` | The brief template and the questions a brief must answer |
| `source-research` | How to build a fact sheet: tier ranking of sources, citation format, how to record disagreement, never from memory |
| `claim-audit` | The ledger, the support categories, the logic check, the realism check, the originality check, and the severity scale |
| `playtest` | Personas, the no answer key rule, the log format, the guessability pass |
| `curate-note` | How to turn an outside item into a candidate Note without copying |
| `status-note` | The fixed shape of the weekly status: done, in flight, waiting on the owner with recommendations, usage, risks |
| `usage-check` | How to read and record usage (see section 4) |
| `preflight` | Already listed in the operating model: run, read and fix, rerun only what failed |

Also to add, when the first two project batches have shown a repeated failure: the hooks (block push without a fresh preflight, block scripted edits). The operating model's own rule applies: add machinery only after a failure shows the need.

Not to add: more roles or skills until a lane repeatedly does the same manual step.

## 3. Self-continuing workflows

Goal in the operating model: work continues while the owner is away, within limits.

### 3.1 What exists

- Backlog pull rule on the board.
- Handover skill for context limits.
- Limits table: three lanes, 60 percent context stop, three retries, nothing public or paid unattended.
- Branch cleanup scheduled in Actions.

### 3.2 What is missing

| Piece | Gap |
| --- | --- |
| A trigger that starts work | Scheduled agent runs. Assumption: cloud project sessions offer a scheduled trigger tool (named `create_trigger` in the session's tool list, not tried). Not yet known: limits on the owner's plan, what a scheduled run may touch, how its usage is counted |
| Daily health check | Reads the board and main, posts a short status. Not built (project issue #26) |
| Stale claim release | A claim with no activity for 24 hours is released by the planner. Nothing does this unattended |
| Content freshness runs | Weekly job that flags overdue and changed content. Needs the validator extension first |
| Batch runner | A planned batch (for example ten guides on one theme) as a set of issues, run three at a time, ending with a coverage update. The pull rule works, a runner that respects the limits and the audit step is not defined |
| Stop signals | The conditions under which unattended work stops and says so: usage at 80 percent, three failures, main red, anything ask first. Written in the model, not enforced by anything |
| Memory discipline | What every session saves to project memory so a new session does not re-ask. Today an instruction in the session prompt, not a documented convention |

### 3.3 Proposal, in order

1. A status note skill and a weekly manual run first. Build the habit before the machine.
2. One scheduled daily check once the status note shape is stable. Start read only: it reports, it does not change.
3. Stale claim release and main sentinel next, because both need the board and CI to have run for a while.
4. A batch runner last. Needs the content audit skill, the validator and the first human reviewed batch. Until then batches are launched by a planner session.

Rule for all: a scheduled run can read, report and open a draft PR. It cannot merge, spend, or touch anything public. This is the operating model's limit, restated.

## 4. Usage management

Known: the operating model assumes a subscription with limits, not pay per token, and states what to spend on. Not yet known: how to read remaining usage from inside a session. The model says the coordinator "reads the usage figures that Claude Code exposes". Whether that is possible from a cloud project session is unverified.

Proposal:

1. Check what is readable (a one time task for the coordinator) and record the answer in a decision file.
2. If readable, `usage-check` prints it in the weekly status. If not, record a proxy: sessions started, PRs delivered, audits run.
3. Budgeting by purpose, not by amount: reserve a share for audits (cheap to run, expensive to skip), a share for method and checks, and only then volume. Avoid spending on infrastructure polish.
4. Unattended window rule from the model stays: pause and report at 80 percent of the weekly budget. It needs a number from step 1 to mean anything.
5. Heavy usage periods (like the owner's current week) change priorities, not rules. Spend on things that compound: methods, checks, pilots.

Cost of the audit step is real. Assumption: an auditor session on every item roughly doubles the usage of that item. This is accepted deliberately, because the audit is what makes the content trustworthy. If usage gets tight, reduce volume, never the audit.

## 5. Metrics

Three groups. Simple to compute from GitHub data and item files.

| Group | Examples | Source |
| --- | --- | --- |
| Pipeline | Issues opened and closed per week, time from claim to merge, PRs bounced by audit, CI failures per PR, stale claims | GitHub API via the status note |
| Quality | Unsupported claims found per audited item, items by trust level, items stale, playtest finish rate, estimate error (measured minus estimated) | Trust records, ledgers, playtest logs |
| Spend | Sessions or PRs per week, audit sessions per item, usage if readable | Status note, usage check |

Use: a falling "unsupported claims per audit" says the drafting process is improving. A rising one says the sources are not reaching the author. A big gap between estimate and measured time says the formula needs a re-fit. None of these is a target to game. They are for spotting trouble.

Not yet known: whether any metric is worth a dashboard. Start with one line each in the status note.

## 6. What the owner must decide, and what we decide

Mostly ours (templates, formats, skills, metrics). Ask first items in this repo:

- Any change to the operating model (adding roles, changing the audit rule). These proposals are for the owner to see, though the recommendation is to adopt them as a package after the M365 pilot audit has shown whether they work.
- Scheduled runs, because they use usage unattended and touch accounts. Recommendation: start with one read only daily status run after the status note has run manually for a week.

Autonomous or tell after: the templates, skills, fact sheet format, ledger format, severity scale, metrics list.

## 7. Order of work for this repo

1. Brief template, fact sheet format, claim ledger format and severity scale (docs, small).
2. Skills `write-brief`, `source-research`, `claim-audit`, `playtest`. Agents: `researcher`, `playtester`. Update `auditor` to point at `claim-audit`.
3. Use them on the M365 pilot (project fundamentals map, slot 2). Record what hurt.
4. Revise from the pilot. Then `status-note`, `usage-check`, and the first scheduled read only run.
5. Hooks, once a repeated slip shows the need.
6. Update `docs/adopting.md` so a new project gets the content pipeline as an optional module, because not every project is a knowledge project.

## 8. Known unknowns

- Scheduled run limits and usage accounting on the owner's plan.
- Whether usage is readable from a project session.
- Whether the brief, fact sheet and ledger overhead is worth it on small items. The pilot will say. Fallback: a lighter ledger for low risk types.
- Whether a researcher agent's web access reaches Microsoft Learn reliably (project issue #36).
