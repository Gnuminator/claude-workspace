# claude-workspace

One place for how the owner's projects are run, so it does not have to be rewritten in every project's CLAUDE.md.

| What | Where |
| --- | --- |
| The rules: roles, decision tiers, decision format, PRs, merging, limits | `docs/operating-model.md` |
| Board labels and how agents pick up work | `docs/board.md` |
| How a project plugs in (CLAUDE.md, CI, labels, plugin) | `docs/adopting.md` |
| What Claude needs access to, and how to grant it safely | `docs/access-plan.md` |
| Actions minutes limit and automatic branch cleanup | `docs/actions-and-branches.md`, `.github/workflows/branch-cleanup.yml` |
| Backlog shape, overnight runs, usage limits, gap list | `docs/unattended-operation.md`, `docs/decisions/0003-unattended-operation.md` |
| How we spar, and the one daily brief | `docs/operating-model.md` section 3, `docs/daily-brief.md`, `docs/decisions/0005-sparring-process.md` |
| Merge bot (merges labelled PRs that pass the checks) | `.github/workflows/merge-bot.yml`, `.github/workflows/merge-bot-caller.yml` (this repo's own caller), `templates/merge-bot-caller.yml`, `tests/merge-bot.test.mjs`, `docs/decisions/0002-merge-bot.md`, `docs/decisions/0004-keep-only-the-guardrails.md` |
| Claude Code plugin (skills and agents) | `plugins/workspace/`, listed in `.claude-plugin/marketplace.json` |
| This repo's own checks (secret scan, dashes, tests, pins), run before every push | `scripts/preflight.sh`, `docs/decisions/0007-preflight-and-secret-scan.md` |
| Reusable CI check other repos call | `.github/workflows/preflight.yml` |
| Issue and PR templates to copy | `templates/ISSUE_TEMPLATE/work-item.md`, `templates/PULL_REQUEST_TEMPLATE.md` |

Licence: MIT (`LICENSE`), the same as the M365 project. Assumption: no licence decision exists for this repo yet, MIT was chosen to match; the owner can change it.

Status: v0.1, proven first in the M365 project (Gnuminator/m365). Keep it small; add things only after a real project needed them.

Rules for this repo: private, no secrets or tokens ever, no em dashes, the merge bot merges every PR after a review pass by a different session (a convention plus a name check, decision 0006), except the guardrail paths, which the owner merges by hand (decision 0004).
