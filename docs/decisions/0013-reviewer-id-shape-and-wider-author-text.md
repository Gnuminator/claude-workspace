# 0013: Stricter reviewer id shape and wider author text in the merge bot

Date: 13 Dec 2026. Decided by: the owner (card "Separate fix later", then "when is later", so it was done the same day). This file is a guardrail change, so the owner hand merges the PR that adds it. It builds on decision 0006 and 0009.

## Decision in one sentence

The merge bot now refuses a reviewer id that does not have the exact shape of a real one, and it reads the PR title, the branch name and the commit author and committer names (not only the body and commit messages) when it looks for the author's ids.

## Why

On 11 Dec the bot merged m365 PR 46 on a pass signed `session_01Rv46HybReviewThread`, an id the reviewer made up. The bot only checked "session_ plus 20 letters or digits", and that string passed. A real session id is `session_01` plus 22 letters and digits (24 characters after `session_`). Assumption: all real ids look like that; the examples seen in this project all do.

## The rule now

1. A reviewer id is either `session_01` plus exactly 22 letters or digits, or `rv_` plus 24 or more hex digits the reviewer makes up (`rv_$(openssl rand -hex 12)`). `rv_` tokens of 20 to 23 digits no longer count.
2. The author id search reads the PR body, title, head branch name, commit messages, and commit author and committer names. A reviewer id found in any of them is a self review.
3. The self review comparison stays loose (20 or more characters, prefix matches), so a cut-down copy of an author id is still caught.

## What can be proven, and what cannot

Can be checked by code: the id has the right shape, and it is not written anywhere in the PR text the author controls.

Cannot be proven: that a different session wrote the pass. Every agent comments under the same GitHub login, so a deliberately made-up id of the right shape (a fresh `rv_` token) still gets through, and so would a well formed made-up `session_01...` id. The change catches mistakes and sloppy ids, not a determined forger. Checking whether a `session_` id is a real one would need the platform to tell the bot, which it cannot do from a GitHub Action. The only real fix remains a separate reviewer identity (a second GitHub account or a GitHub App used only by reviewers, whose login the bot would require to differ from the PR author's). Not built, and not free of cost: every reviewer session would need that account's token. Until then, independence also rests on the coordinator starting reviewers as separate sessions.

## Proof

`tests/merge-bot.test.mjs`: the PR 46 style id, a short `rv_` token, and an id hidden in the title, branch, author name or committer name are all refused; existing cases still pass.

Revisit on: when a separate reviewer identity exists, or on 27 Dec 2026, whichever is first.
