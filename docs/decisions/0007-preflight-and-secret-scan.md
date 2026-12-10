# 0007: A real preflight and secret scan in claude-workspace

Date: 5 Dec 2026. Asked by: the owner, as foundation fix 9 (finding 11 of the foundations audit). Status: proposed in a PR; the owner merges it by hand because it changes workflows and guardrail files.

## Decision in one sentence

This repo now has `scripts/preflight.sh`, the one command agents run before every push and the Self check workflow runs in CI, and it includes a secret scan and a dash check.

## Why

The audit found that this repo had a small CI job but no secret scan, and no single command an agent could run locally. Rules said "no secrets, no em dashes" and nothing but the dash check enforced it. The repos are about to go public, so a leaked token here would be worse than one in a private repo.

## What preflight checks (6 steps)

1. Secret scan: `scripts/secret-scan.mjs`, copied from M365 (same rules, same allow list file `scripts/secret-scan-allow.txt`, which does not exist yet because nothing needed it). It prints file, line and rule, never the matched text.
2. No em or en dashes in any file, including the script itself (the two characters are built from bytes in the script, so it holds none).
3. JavaScript syntax check of every `.js`, `.mjs` and `.cjs` file in the repo, plugins included.
4. Every `*.test.mjs` file in the repo, in any folder, found with NUL separated names so a space in a name cannot drop one.
5. Every workflow sha pin is on main (`scripts/check-workflow-pins.mjs`). Needs the gh CLI signed in, which CI has.
6. The plugin and marketplace manifests are valid JSON.

## Guardrails added

The merge bot caller now also refuses to merge changes to `scripts/preflight.sh`, `scripts/secret-scan.mjs`, `scripts/secret-scan-allow.txt` and `tests/secret-scan.test.mjs`, plus `scripts/check-workflow-pins.mjs`, `tests/check-workflow-pins.test.mjs` and `tests/preflight.test.mjs`, so the owner merges those by hand. Otherwise a PR could switch off the very check that reads it.

## Proof (5 Dec 2026, run locally)

Clean main plus this change: `sh scripts/preflight.sh` ends with "preflight passed".
Each planted bad case made it fail with exit 1, and removing it made it pass again: a GitHub token shaped string (step 1, "looks like a secret (github-token)"), an em dash and an en dash in a new file (step 2), a syntax error in a new `.mjs` (step 3), and a merge bot pin to a sha that is not on main (step 5). CI proof is the Self check run on the PR.

## Review round 1 (reviewer said "not yet", all fixed)

The reviewer found that a NUL byte, a file over 2 MB, or `grep -I` let a token or dash through, that `plugins/` was not syntax checked, that tests in subfolders did not run, and that the pin check script and its test were not protected. Now: every file is scanned (read as latin1, NUL bytes dropped so UTF-16 and split tokens are seen), a file over 64 MB fails with `file-too-large-to-scan` instead of being skipped, the dash check uses `grep -a`, syntax and tests cover the whole repo, and the pin check files are protected. Each has a test (`tests/secret-scan.test.mjs`, `tests/preflight.test.mjs`, which runs the script in a throw away repo with planted cases).

## Limits

- The secret scan and the dash check read bytes, not meaning. A secret that is gzipped, base64 encoded or otherwise transformed is not recognised, and neither is a dash written as UTF-16 text (the secret scan drops NUL bytes so UTF-16 tokens are found, but the dash check looks for the UTF-8 bytes only). Someone who wants to hide a token or a dash can. This is a guard against accidents, not against a determined author; the independent review is the second lock.
- A binary file that happens to hold the bytes of a dash fails the dash check. There is no binary file in this repo, and a real one can be handled when it exists.
- Files git ignores are scanned only if they are in the working folder (the scan lists tracked and new, not ignored, files), so a token in an ignored file is not reported. Accepted: it cannot be committed.

- Same secret rules as M365, so the same blind spots: only high confidence shapes, not a password in plain words.
- The Self check workflow runs it, but nothing blocks a merge on a red check except the merge bot, which waits for CI to be green. Branch protection is not enabled (GitHub Free, private repo).
- The reviewer in M365 is told to review cw PRs by hand-written steps in `docs/autopilot/reviewer.md`, not by the tick script, because the tick script (a guardrail) only reads one repo.
