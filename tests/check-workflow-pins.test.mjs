// Tests for scripts/check-workflow-pins.mjs. A fake `gh` shell script stands in for GitHub:
// the last character of the sha decides the answer, so no network is needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { findPins } from '../scripts/check-workflow-pins.mjs';

const SCRIPT = new URL('../scripts/check-workflow-pins.mjs', import.meta.url).pathname;
const sha = (c) => c.repeat(40);

// 1 identical, 2 behind (ancestor of main), 3 ahead, 4 diverged, 5 no common ancestor, 6 no such commit,
// 7 plain 404 (the repo is readable, so the commit is missing; in Hidden/repo the repo is unreadable too),
// anything else: odd answer.
const FAKE_GH = `#!/bin/sh
# Second kind of call: is the repo itself readable? Only Hidden/repo is not.
case "$2" in
  repos/Hidden/repo) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
  repos/*/compare/*) ;;
  repos/*) echo ok; exit 0 ;;
esac
case "$2" in
  *1) echo identical ;;
  *2) echo behind ;;
  *3) echo ahead ;;
  *4) echo diverged ;;
  *5) echo "gh: No common ancestor between main and x. (HTTP 404)" >&2; exit 1 ;;
  *6) echo "gh: No commit found for SHA: x (HTTP 422)" >&2; exit 1 ;;
  *7) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
  *) echo weird ;;
esac
`;

function project(workflowText, extraEnv = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pins-'));
  mkdirSync(join(dir, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(dir, '.github', 'workflows', 'a.yml'), workflowText);
  const gh = join(dir, 'fake-gh');
  writeFileSync(gh, FAKE_GH);
  chmodSync(gh, 0o755);
  const r = spawnSync(process.execPath, [SCRIPT, dir], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, PIN_CHECK_GH: gh, ...extraEnv },
  });
  return { code: r.status, out: r.stdout };
}

const wf = (ref, repo = 'Owner/repo') => `jobs:\n  x:\n    uses: ${repo}/.github/workflows/w.yml@${ref}  # note\n`;

test('parser: finds sha pins only, skips tags, local paths, docker and comments', () => {
  const text = [
    `    uses: a/b/.github/workflows/c.yml@${sha('1')}`,
    `      - uses: actions/checkout@v4`,
    `      - uses: ./.github/actions/local`,
    `      - uses: docker://alpine:3`,
    `    # uses: a/b/.github/workflows/c.yml@${sha('2')}`,
    `      - uses: "x/y@${sha('3')}"`,
    `      - uses: x/z@abc1234`,
  ].join('\n');
  const pins = findPins(text, 'f.yml');
  assert.deepEqual(pins.map((p) => [p.repo, p.ref.slice(0, 7), p.line]), [
    ['a/b', '1111111', 1],
    ['x/y', '3333333', 6],
    ['x/z', 'abc1234', 7],
  ]);
});

test('passes when the pin is main or an ancestor of main', () => {
  assert.equal(project(wf(sha('1'))).code, 0);
  assert.equal(project(wf(sha('2'))).code, 0);
});

test('fails when the pin is ahead, diverged, in old history, or missing', () => {
  for (const c of ['3', '4', '5', '6', '7']) {
    const r = project(wf(sha(c)));
    assert.equal(r.code, 1, `case ${c}`);
    assert.match(r.out, /FAIL/);
  }
});

test('fails on a short sha, because uses: needs the full one', () => {
  const r = project(wf('abc1234'));
  assert.equal(r.code, 1);
  assert.match(r.out, /full 40 character/);
});

test('a repo GitHub cannot be asked about fails closed, and only warns when told to', () => {
  const strict = project(wf(sha('7'), 'Hidden/repo'));
  assert.equal(strict.code, 1);
  assert.match(strict.out, /could not ask GitHub/);
  const lenient = project(wf(sha('7'), 'Hidden/repo'), { PIN_CHECK_UNREADABLE: 'warn' });
  assert.equal(lenient.code, 0);
  assert.match(lenient.out, /WARNING .*NOT CHECKED/);
});

test('warn mode never hides a definite failure', () => {
  const r = project(wf(sha('5')) + wf(sha('7'), 'Hidden/repo'), { PIN_CHECK_UNREADABLE: 'warn' });
  assert.equal(r.code, 1);
});

test('an odd answer from GitHub is not treated as ok', () => {
  assert.equal(project(wf(sha('8'))).code, 1);
});

test('finds no workflow files at all: fails instead of passing on nothing', () => {
  const r = spawnSync(process.execPath, [SCRIPT, mkdtempSync(join(tmpdir(), 'empty-'))], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /no workflow files/);
});
