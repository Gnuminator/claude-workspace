# How the Claude projects beta works

Written 3 Dec 2026 for the owner. Information gathering only: nothing here changes the operating model.

Labels: **Docs** (official Anthropic docs, read 3 Dec 2026), **Observed** (seen in this project), **Third party** (blogs, not Anthropic), **Assumption**, **Not yet known**. The official docs page was cut off partway when fetched, so a few items below come from a summary of the rest of that page. Those are marked **Docs (summary)**. Re-check them before relying on them.

Sources: [Claude projects docs](https://code.claude.com/docs/en/claude-projects), [launch post, 17 Sep 2026](https://claude.com/blog/projects-redesigned), [DevOps.com](https://devops.com/anthropic-adds-a-coordinator-to-claude-projects-for-running-ai-work-in-parallel/), [MindStudio](https://www.mindstudio.ai/blog/claude-projects-agentic-os-threads/), [Claude Code usage limits, DataCamp](https://www.datacamp.com/tutorial/claude-code-usage-limits), [weekly limits article](https://support.claude.com/en/articles/15910845-claude-code-may-august-2026-weekly-limits-promotion).

## 1. The short version

- A project is one long conversation. A coordinator Claude talks to you in it and starts a thread for each task. Each thread is a full cloud Claude Code session with its own context, usually on its own branch, usually ending in a pull request.
- The coordinator only sees what threads report back, not every step they take. That is by design, and it is why you see a checklist and not a live log.
- Project memory is a folder of small files, with `MEMORY.md` as the index. Every new thread reads it at start.
- Every running thread, the coordinator, and PR watchers all draw on your one plan. Many threads at once means limits arrive much sooner. The docs say so directly.
- It is a public beta. Things will move. Treat this note as a snapshot.

## 2. How the pieces relate

| Piece | What it is | Source |
| --- | --- | --- |
| Project | One ongoing conversation plus its settings, memory, files and threads | Docs |
| Coordinator | The Claude in the project chat. Decides what becomes a thread, tracks them, answers quick questions itself | Docs |
| Thread | A separate session with its own context. Does one piece of work and reports back | Docs |
| Project instructions | Standing rules, up to 16,000 characters, sent to the coordinator and every new thread | Docs |
| Project memory | Files Claude writes itself, indexed by `MEMORY.md`, read by every cloud thread at start | Docs |
| Repo `CLAUDE.md` | Rules specific to one repo. Cloud threads read it. Keep repo rules here, not in prompts | Docs |
| Overview pane | Side panel: Threads tab (Ready for review, Waiting on you, Working, Landing, Idle, Resolved), Context tab, Scheduled tasks | Docs |

What a new cloud thread starts with: project repos and files, instructions, memory, each repo's `CLAUDE.md`, and the connectors on your claude.ai account that the environment's network allows. It does not load `.mcp.json`, or hooks, permission rules and env from `.claude/settings.json`. So rules that depend on a settings hook (for example "block push without preflight") do not run in cloud threads. Docs.

Changes to instructions and thread model settings reach new threads, not ones already running. Docs (summary).

## 3. Your pain points, one by one

### 3.1 "I can't see a thread's live reasoning or tool calls"

- Docs: you can open a thread from its row in the Threads tab. From there you can read its messages, see what it is working on now, steer it, answer permission prompts and stop it.
- Not yet known: whether a full transcript or tool call view exists. The docs never mention tool calls. The launch post only says you can "dive into each individual thread to examine and steer the details".
- Observed: what reaches you is the checklist and replies. The model's reasoning and tool output do not.
- Practical workarounds (Assumption, all are ways to get the record into a place you can read):
  1. Ask threads to put evidence in the PR description or a file, for example "list the commands you ran and their results". The PR and the commit history are the durable record.
  2. Ask for a short "what I checked" line in every result. Our operating model already wants evidence attached to claims.
  3. For a deep look at one thread, run it through Remote Control on your computer, where it is a normal Claude Code session. Docs say local threads run with your machine's tools and permission rules. Whether the terminal transcript is then easy to read is Not yet known here.

### 3.2 "Questions get missed unless they are on decision cards"

- Docs: threads that need you appear under "Waiting on you" in the Overview pane. The docs do not describe decision cards at all.
- Observed: decision cards work and are the reliable way to ask. A question buried in a long reply is easy to miss.
- Recommendation: keep the current rule, every question on a card, with a recommended option. Also scan "Waiting on you" in the Overview pane when you return.

### 3.3 Usage limits with about 12 parallel threads

- Docs, verbatim in spirit: "You reach your usage limits sooner with a project than with a single session, especially on a Pro plan." Running threads, the project conversation and threads watching a PR all draw on your plan.
- Docs: a thread that hits a limit waits and continues when it resets, by default. Setting: Project settings > General, "Continue threads automatically when usage limits reset". Project settings > Usage shows token use by thread.
- Third party (DataCamp, July 2026): there is a 5-hour rolling window and weekly caps. Both rate limit you. The plan is shared with Claude chat. Max has an overall weekly limit plus a separate Sonnet limit, and a Sonnet request has to fit under both.
- Docs (support article): the 50 percent weekly promotion ended 13 Sep 2026. Since 14 Sep 2026 weekly Claude Code limits are a permanent 25 percent above the pre-promotion level. Which plan the owner is on and its exact limits is Not yet known here.
- Not stated anywhere I found: exact token counts, a thread cap, or how the coordinator is counted compared with threads. "Parallel threads use the pool faster" is an inference, but a safe one.
- Ways to spend less, in order of effect (Docs for the first three, rest Third party or Assumption):
  1. Smaller model or lower effort for threads (Project settings > General).
  2. Fewer threads at once. You can ask the coordinator to run fewer.
  3. Add only the one or two repos nearly every task touches.
  4. Do not switch models mid-thread. Prompt caches are per model (Third party).
  5. Keep `CLAUDE.md` short, disconnect unused connectors (Third party).
  6. Start a fresh thread after a long idle period, past the cache lifetime (Docs).
- Observed: a session can read its 5-hour status and reset time, but not a weekly percentage. What a limit hit does to a running session is Not yet known.

### 3.4 "An agent couldn't edit a GitHub issue's control lines"

- Not in the docs. Likely cause (Assumption): the GitHub integration in cloud sessions only permits `gh api` REST calls and refuses GraphQL, and some issue writes are scoped. The operating model already has "only the owner edits control lines" for #99, so this may be a feature. Not verified for the specific failure the owner saw. Worth one test with the exact `gh api` call and its error text.

## 4. Scheduled tasks

- Docs: ask Claude to put part of the work on a schedule. It becomes a cloud scheduled task (a routine). Docs (summary): tasks made inside a project run as threads in that project, show under Scheduled tasks in the Overview pane, and do not run while the project is archived, paused, or the coordinator is off.
- Not yet known: the full list of trigger types (the docs point to a separate routines page I did not read), and any cap on number of tasks.
- Observed in this project: a fresh session per run starts in the project. Agents can disable a scheduled task but cannot re-enable or edit it, so use delete and recreate. Only the owner can re-enable on claude.ai. Runs fired by a trigger do not show in the session list. Details are in project memory under autopilot platform facts.

## 5. Models and effort

- Docs: Project settings > General has Threads (model and effort for new threads) and Coordinator (model for the project chat). A running thread can change model from its own picker. A single task can ask for a different model in its text.
- Observed in this project: threads on Sonnet 5.5 at Medium effort, coordinator on Opus 5.5.
- Recommendation: keep Medium and Sonnet for routine threads, and ask explicitly for a stronger model only for review or hard design work. Docs do not give effort guidance. Third party advice is Opus for architecture, Sonnet for implementation, Haiku for light reads.

## 6. Memory

- Docs: memory is files. View or delete them in Project settings > Memory. You cannot delete `MEMORY.md`. You can tell Claude to remember or forget. It is separate from repo `CLAUDE.md` and from local Claude Code memory. It is off if claude.ai memory is off.
- Not yet known: size limits per file or total. Our own rule is under 4 KB per file with a short index.
- Docs (confirmed against the full page by the reviewer thread): a project cannot be shared with other users, and threads cannot be moved between projects. A third party blog claims Team and Enterprise owners can share, but the docs are the better source. This project is private anyway.
- Do not put secrets in memory.

## 7. Device access and Remote Control

- Docs: a thread can run on your computer via "Work locally" (Remote Control). It uses the machine's tools, MCP servers, hooks and permission rules, but starts without memory files loaded. Needs Claude Code 2.1.302 or later. Threads pause if the computer sleeps and stop if the app quits.
- Folders outside the approved list need an Allow card.
- Recommendation: use cloud threads by default and Remote Control only for work that needs your machine, as our instructions already say.

## 8. Known limits and risks

- Docs: the cloud sandbox pauses between turns. If it cannot resume, the thread restarts from a fresh clone and uncommitted work can be lost. So: commit and push work in progress on long tasks.
- Docs: threads cannot be moved between projects. Docs (summary): projects cannot be merged, and classic projects cannot be upgraded if shared or archived.
- Not available in the terminal CLI, VS Code or JetBrains. Some organizations (for example HIPAA or Zero Data Retention) cannot use it. Docs (summary).
- Upload limits: 1,000 files and 2 GB at a time, 480 MB per file, 10 folders in total. Docs.

## 9. Best practices

From the docs:
1. Set project instructions once, then run one thread before the rest. Fix gaps in instructions or the environment once, not in each prompt.
2. Repo rules go in that repo's `CLAUDE.md`.
3. Ask threads to commit and push work in progress.
4. Start a fresh thread after a long idle period.
5. Ask the coordinator to run fewer threads at a time and answer small questions itself.
6. Tell Claude to remember corrections so later threads start with them.
7. If several threads report the same wrong assumption, fix the shared gap once and re-run one thread first.

Suggested for this project (Assumption, not in force):
- Keep the worker count low while the weekly limit is the real constraint, and spend it on the highest value epics first.
- Require every thread result to carry a "what I checked" line and put evidence in the PR, since the transcript is not visible to you.
- Re-check this note in a few weeks. It is a beta and the docs moved between September and now.

## 10. Open questions

1. Is there a way in the app to read a thread's full transcript and tool calls? Not yet known. Worth checking the thread view in the app directly, since the docs are silent.
2. What exactly does a usage limit hit do to a running thread, and does the coordinator share the same pool with threads? Not yet known.
3. Trigger types, caps for scheduled tasks and threads. Not yet known.
4. Memory size limits. Not yet known.
5. The real usage limits that apply to this setup. Not yet known.
