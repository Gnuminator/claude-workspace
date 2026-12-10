# The board (shared rules)

Every project using this repo keeps status in its own GitHub Issues, with these labels and rules. Status lives in GitHub Issues. This is the single place to see what is done, what is next, and what needs the owner. See `operating-model.md` section 4 for why.

## Status labels

Every open issue carries exactly one status label. Flags can be added on top.

Status (exactly one):

| Label | Meaning |
| --- | --- |
| `status:backlog` | Not ready: missing detail or waiting on something |
| `status:ready` | Clear goal and done criteria. Any free agent may claim it. Only the coordinator or planner moves an item to ready, so do not promote items yourself |
| `status:in-progress` | Claimed. An assignee or a draft PR exists |
| `status:in-review` | PR open, waiting for independent review and checks |

Flags (added on top of a status):

| Label | Meaning |
| --- | --- |
| `needs-owner` | Only the owner can decide or do this. Always has a recommendation in the issue |
| `blocked` | Waiting on another issue, named under "Depends on" |

Done means the issue is closed, normally by a merged PR that says `Closes #N`.

Other labels: `area:*` (defined per project), `size:S|M|L`, `priority:0` to `priority:3` (0 first).

## How an agent picks up work

1. List ready items that are not blocked: `gh issue list --label status:ready --search "-label:blocked" --limit 100 --json number,title,labels`.
2. Take the one with the lowest `priority:N` label (the list is not sorted for you).
3. Claim it: assign yourself and swap `status:ready` for `status:in-progress`.
4. Open a draft PR early that says `Closes #N`. Swap to `status:in-review` when marked ready.
5. A claim with no commits and no PR activity for 24 hours is stale (3 hours for unattended workers, see `operating-model.md` section 6). The planner releases it back to `status:ready`.
6. Never invent work. If something is missing, open an issue as `status:backlog`.

## How the owner reads it

- Your move: the issues labelled `needs-owner`.
- What is in flight: `status:in-progress` and `status:in-review`.
- A visual board is optional. A cross-repo GitHub Project can sit on top later without changing anything here.

## Limits

GitHub Projects (the drag and drop board) could not be created from the agent sessions so far (to verify), so this label based board is the working version. It does the same job and a Project view can sit on top later without changing anything here.
