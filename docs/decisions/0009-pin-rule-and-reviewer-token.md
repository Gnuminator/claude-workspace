# 0009: Pin rule and reviewer token for the merge bot

Date: 10 Dec 2026. Decided by: the owner (cards: "Yes, paths only", and "the bot does all merges unless the impact is ultra mega"). This file is a guardrail change, so the owner hand merges the PR that adds it.

## Decision in one sentence

The merge bot may merge a PR that touches the pin folder only when the change is one of two narrow kinds, checked by code (`pin-rule` block in `merge-bot.yml`, tested in `tests/merge-bot.test.mjs`); and a reviewer may sign with a token it makes up itself, because a thread session cannot reliably see an id of its own.

## The pin rule

New caller input `pin-dir` (for example `content/kb/pins/`). A changed file there passes only if:

1. It is an existing repo pin and only `pathScope` changed, and the change only adds entries. Every old entry stays, no entry repeats, and each added entry is a plain relative path (letters, digits, `.`, `_`, `-`, `/`; no `..`, no `.` segment, no leading, trailing or double slash, no backslash, at most 300 characters). Every other field must be equal, which covers repo, branch, commit, licence, licence url, attribution and notes.
2. Or it is a live-capture pin (new, or an edit of one): only the known live-capture fields, licence `not-yet-known`, licenceCheck `assumption`, attribution source `https://learn.microsoft.com/`, a 64 hex sha256, exactly one plain file name in `pathScope`, and every page an `https://learn.microsoft.com/` address with no `..`, no query, no `@`. Other hosts go to the owner.

Everything else needs the owner: a new repo pin, a new mirror, a changed commit or licence, a deleted or renamed pin, removed paths, an odd file name (or other letter case in the folder), bad or unreadable JSON, a read error. The check fails closed: anything it cannot read or does not understand is a reason to stop. The old text is read from the default branch tip, the new text at the PR head sha, both through the API. The bot still never checks out PR code.

## What stays with the owner

Workflows and actions (the bot itself), the secret scan, preflight and the validators, schema changes (`content/schema/`), the hand-merge list itself (`protected-paths` in the caller, README rule 3 and `tests/guardrail-list.test.mjs`), and the pin changes above. Everything else is merged by the bot after an independent review pass.

## Reviewer token

A reviewer name must hold one id that is not in the PR: either `session_` plus 20 or more letters or digits (as before), or `rv_` plus 20 or more lowercase hex digits that the reviewer generates itself (`rv_$(openssl rand -hex 12)`). The bot refuses a pass whose id appears anywhere in the PR body or commit messages (`session_`, `cmsg_` or `rv_`, any case, or a prefix or extension of one).

Why: on 10 Dec the author and the reviewer both read the same `session_` string, so the id compared equal and the bot correctly refused PR 10. A token made up at review time cannot be in the author's commits unless the author read the review first. Alternatives rejected: comparing against commit trailers only (that is what failed); requiring a distinct GitHub login (not available on the Free plan, every agent uses one login).

## Limits

- Still a name check, not proof. An author who makes up a token on purpose gets a pass. Real independence is a process fact: the coordinator checks platform thread ids before it starts a reviewer.
- A pin change that is not path only waits for the owner even when it is harmless. Intended.

Revisit on: a case where the pin rule blocks routine work, or when GitHub gives each agent its own login.
