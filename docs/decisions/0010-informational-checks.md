# 0010: Informational checks for the merge bot

Date: 10 Dec 2026. Decided by: the owner (asked for the fix after the bot refused every record PR on m365). This file is a guardrail change (it edits the merge bot), so the owner hand merges the PR that adds it.

## Decision in one sentence

The merge bot has a new caller input `informational-checks`: check runs whose name exactly matches a listed line are not counted, so a red or running one no longer blocks a merge, while every other check still must pass.

## Why

The m365 `live-check` job compares record text with the live Learn page and goes red on purpose whenever a page has drifted. The signal is meant for the independent reviewer, who reads it before passing. The bot treated the red job like a failed test and refused PRs 15 to 18 ("CI check `live-check` ended as failure"). Making the job exit 0 would hide the signal, so the bot learns to skip it instead.

## Rules

- Matching is exact and case-insensitive on the whole check name, or on the part after the last ` / ` (so `Live check / live-check` matches the entry `live-check`). A longer name that merely contains the entry does not match.
- An informational check is skipped, whether it is green, red or still running. It is never the only CI: with no other check the bot still waits ("No CI check has reported").
- Fail closed: a line with a character outside letters, digits, space and `. _ / -`, longer than 100 characters, or made only of punctuation makes the bot refuse every PR until the caller is fixed.
- Default is empty, so nothing changes for a caller that does not set it. `ignore-checks` (substring match, for the bot's own run) is unchanged.
- The caller's list sits in a workflow file, which is protected, so only the owner can change it.

## Limits

A workflow that is still running under a name other than the listed check name (for example the workflow called `Live check`) is still waited for by the existing "workflow still running" rule. That only delays a merge, it never lets one through.

Revisit on: a second informational check appears, or reviewers stop reading the red signal.
