---
name: ship-lane
description: Use when implementing one backlog item end to end: claim it, build it, run preflight, open a draft PR early, get independent review, hand back unmerged.
---

1. Claim one `status:ready` issue (lowest `priority:N`, not `blocked`): assign yourself, swap to `status:in-progress`. Never invent work.
2. Edit files with the Edit tool only. No sed or scripted edits on source.
3. Use cheap Reader subagents for broad exploration so your own context stays free.
4. Run the project's preflight (for example `npm run preflight`) and pass it before every push.
5. Open a draft PR right after the first green commit. Start the body with the attribution lines the project requires, say `Closes #N`, link any decision record, and list remaining steps.
6. Stop new work at about 60 percent of your context. Push, keep the PR current, write a handover (see the handover skill).
7. Mark ready only when done. Swap to `status:in-review`. An independent reviewer (not you) checks it and posts the standard review comment from the PR template. You never merge. When CI is green and the review passes at the current head sha, add the label `ready-to-merge` (`gh api repos/<owner>/<repo>/issues/<n>/labels -f "labels[]=ready-to-merge"`); the merge bot merges and comments. If the PR touches a guardrail path (the project's `protected-paths`: workflows and actions, `.claude/`, the secret scan, the autopilot stop and control logic), add `needs-owner` instead. The operating model and CLAUDE.md are no longer guardrails. Read the bot's comment: it says what is still missing.
8. Max 3 retries on one CI failure, then escalate to the planner.
