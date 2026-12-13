# 0006: Stricter reviewer name check in the merge bot

Date: 5 Dec 2026. Decided by: the owner, option B on audit question Q1 ("B: stricter name rule"), tapped on a decision card in the M365 project chat. (A card tap is not typed words. If a guardrail change needs them, the owner confirms in one line.)

## Decision in one sentence

The merge bot only accepts a `Review by <name>: pass at <sha>` comment when the name holds a full session id that is not the id of any author of the PR, and it refuses a PR that names no author session at all.

## Why

The foundations audit (finding 2, fix 4) found that the old rule read author ids from the PR body and commit messages only. A PR with none of those had an empty list, so any reviewer name passed, including names like "reviewer 6" that say nothing about who reviewed. 46 of 127 bot merges carried such a name.

## The rule

1. Author ids: every `session_...` or `cmsg_...` found in the PR body and commit messages (the attribution line and the `Claude-Session:` link), compared without regard to case.
2. If the PR names no `session_...` id at all, the bot does not merge it ("independence cannot be checked"). The owner can hand merge it. This closes the "just leave the link out" gap.
3. The reviewer name must contain a full session id: `session_` plus at least 20 letters or digits. Names like "reviewer 6" or `session_01SHORT` are refused.
4. A pass is refused as a self review if the name contains an author id, or a reviewer id is equal to, a prefix of, or begins with an author id (so cutting the id short does not help).
5. A `not yet` is never filtered, only a `pass`.

## What this does not do

Honest label: this is a convention plus a name check, not independent review. An author that writes a pass with a made up full session id still gets through, because all comments come from one GitHub login and the bot cannot see which session wrote them. The only real fix is a separate reviewer identity (a GitHub App or a second account that only reviewers use). That is audit option A, planned next. Until then docs must not call the bot's pass "independent".

## Proof

`tests/merge-bot.test.mjs` runs the shipped bot script against a fake GitHub: a self pass, a cut-down copy of the author id, an upper case copy, a name with both ids, short or missing ids, and a PR with no author link are all refused. A pass with a full, different session id merges.

## Live proof (5 Dec 2026)

The live proof is in the comments of the PR that added this paragraph (claude-workspace PR 24): a pass named after the authoring session was refused by the live bot, and a pass named "reviewer 6" was refused as having no full session id. The same PR then shows the valid case live: a pass from a different real session, named `reviewer session_01SuueLQ6PTNjFNepUi9uxop`, was posted at 13:06:38Z at the final head sha and the bot merged at 13:06:57Z (merged_at 13:06:55Z). The limit stays: that pass was posted from the same GitHub login as the author's comments, so the live run shows the name check works, not that the reviewer was independent. The pin that makes the rule live in both repos is claude-workspace PR 23 and m365 PR 747.

## Update 13 Dec 2026

The revisit came due. The weakness showed up on 11 Dec (m365 PR 46 merged on a made-up id). Decision 0013 tightens the id shape and widens the text searched for author ids. It does not give real proof; see that file for what can and cannot be checked. The real fix, a separate reviewer identity, is still not built.

Revisit on: when a separate reviewer identity exists, or on 27 Dec 2026, whichever is first.
