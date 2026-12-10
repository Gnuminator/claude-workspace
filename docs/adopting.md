# Adopting this repo in a project

Labels: **Verified** means we tested it here. **Documented** means Claude Code's docs say so, untested by us. **Assumption** means unknown, to check.

## 1. Rules: point, do not copy

Add a short `CLAUDE.md` to the project repo that says where the shared rules live and lists only project-specific rules. Template:

```
# <Project>
Shared rules: Gnuminator/claude-workspace, docs/operating-model.md and docs/board.md. Read them first.
Project specifics: <area labels, preflight command, decision records in docs/decisions/>
Standing rules: Edit tool only for source; draft PR early; run preflight before push; never merge your own PR.
```

How a session reads the shared repo:
- Cloud project threads: attach `Gnuminator/claude-workspace` to the project (Project settings, repositories). Then the repo is available to read. Verified for repo access in general (the m365 repo works this way); that a session reads the shared repo when CLAUDE.md says so is an Assumption until tested in the first run.
- Desktop Claude Code on the owner's PC: clone `claude-workspace` next to the projects, then CLAUDE.md can import it with `@../claude-workspace/docs/operating-model.md` (Documented: relative imports work, outside-folder imports need a one-time approval, four hops max). Needs the clone to exist at that path.

## 2. Plugin (skills and agents)

Plugin `workspace` in the marketplace `claude-workspace` (this repo). Documented install on desktop or CLI:

```
/plugin marketplace add Gnuminator/claude-workspace
/plugin install workspace@claude-workspace
```

Private GitHub repo: works if the PC has git access to it (for example `gh auth login`, then `gh auth setup-git`). Documented; background auto-update needs that credential too.

Cloud project threads: the docs say cloud sessions do NOT pick up marketplaces listed in a repo's settings. The documented route is to enable the plugin on the claude.ai account (claude.ai/customize/plugins). Whether a private GitHub marketplace can be added there for a personal account is an Assumption: `ListPlugins` showed nothing enabled on this account on 2026-12-03. Fallback that needs no plugin: the shared rules are read from the attached repo (section 1), and the skill text is short enough to live in the rules.

## 3. CI

In the project's `.github/workflows/ci.yml`:

```
jobs:
  preflight:
    uses: Gnuminator/claude-workspace/.github/workflows/preflight.yml@main
    with:
      command: sh scripts/preflight.sh
```

Pin the reference (`@main` above is for reading only). Use a full commit sha, with the version in a comment, so an edit to this repo cannot change every project's CI at once:

```
    uses: Gnuminator/claude-workspace/.github/workflows/preflight.yml@<full-sha>  # v0.1
```

Bump the sha deliberately, in its own PR, after the shared repo's `self-check.yml` passes. (A tag such as `@v0.1.0` works too; a sha avoids needing to create one.)

For a private shared repo, set once on `claude-workspace`: Settings, Actions, General, Access, choose "Accessible from repositories owned by the user Gnuminator". Whether Free plans offer that setting is an Assumption to check. If not, keep the project's own ci.yml (m365 does this today); nothing breaks.

## 4. Labels and templates

Copy the labels from `docs/board.md`, `templates/ISSUE_TEMPLATE/work-item.md` and `templates/PULL_REQUEST_TEMPLATE.md` (to `.github/pull_request_template.md`) into the project. `area:*` labels are per project.

## 5. Merge bot (merging without a human click)

What it is: `.github/workflows/merge-bot.yml` here, called from each project. When a PR carries the label `ready-to-merge`, the bot checks CI, the review comment, the up-to-date branch and the guardrail paths, then merges with the Actions token. Agents add a label instead of merging. Why and what it cannot do: `docs/decisions/0002-merge-bot.md`.

Steps for a project:

1. Make sure the project's CI workflow is named `CI` and has `workflow_dispatch:` under `on:` (the bot starts it after a merge, because merges by the Actions token do not start push workflows themselves).
2. Copy `templates/merge-bot-caller.yml` to `.github/workflows/merge-bot.yml`. Pin `uses:` to a full claude-workspace commit sha, as in section 3.
3. Create the label once per repo: `gh api repos/<owner>/<repo>/labels -f name=ready-to-merge -f color=0e8a16 -f description="Checks done. The merge bot may merge this."`
4. Add `needs-owner`, `major-release` and `hold` labels if the repo lacks them. A PR with any of them is never merged by the bot.
5. Copy the updated `templates/PULL_REQUEST_TEMPLATE.md`.

GitHub settings the owner may need (click by click, only if a step fails):

- On `claude-workspace`: Settings, Actions, General, Access: "Accessible from repositories owned by the user Gnuminator". Already needed for the shared preflight workflow, so normally done.
- On each project repo: Settings, Actions, General, Workflow permissions. The caller asks for the permissions it needs in the workflow file, so "Read repository contents and packages permissions" can stay selected. (Assumption: a `permissions:` block in the workflow is enough on its own, so this may never be needed.) If the first run fails with "Resource not accessible by integration", choose "Read and write permissions" here and press Save, then re-run.
- "Allow GitHub Actions to create and approve pull requests" is NOT needed. The bot merges, it does not approve.
- Settings, General, Pull Requests: leave "Allow auto-merge" off. The bot is the one path to a merge.

Agent routine at the end of a lane: CI green, then add the label first, `gh api repos/<owner>/<repo>/issues/<n>/labels -f "labels[]=ready-to-merge"`, and only then post the independent review comment at the current head sha (the comment is what wakes the bot, decision 0008; if the order is reversed the schedule picks it up within 3 hours). If the PR changes a guardrail path (the project's `protected-paths`), add `needs-owner` instead and tell the coordinator. After the label, read the bot's comment: it says what is still missing.
