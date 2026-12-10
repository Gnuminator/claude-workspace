// Runs scripts/preflight.sh in a throw away copy of a tiny repo, with planted bad cases, to prove each
// check fails. The pin check and the secret scan are stubbed (they have their own tests), so this file
// tests only the shell script: dashes, syntax, test discovery, manifests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

const PREFLIGHT = new URL('../scripts/preflight.sh', import.meta.url).pathname;
const EM = Buffer.from([0xe2, 0x80, 0x94]);
const EN = Buffer.from([0xe2, 0x80, 0x93]);

function makeRepo(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'preflight-'));
  const put = (p, data) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), data);
  };
  mkdirSync(join(root, 'scripts'));
  copyFileSync(PREFLIGHT, join(root, 'scripts/preflight.sh'));
  put('scripts/secret-scan.mjs', 'process.exit(0);\n');
  put('scripts/check-workflow-pins.mjs', 'process.exit(0);\n');
  put('tests/ok.test.mjs', "import { test } from 'node:test'; test('ok', () => {});\n");
  put('.claude-plugin/marketplace.json', '{}\n');
  put('plugins/workspace/.claude-plugin/plugin.json', '{}\n');
  for (const [p, data] of Object.entries(extra)) put(p, data);
  return root;
}
// NODE_TEST_CONTEXT would make the inner `node --test` behave as a child of this run and hide its failures.
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
const run = (root) => spawnSync('sh', ['scripts/preflight.sh'], { cwd: root, encoding: 'utf8', env });

test('clean tiny repo passes', () => {
  const r = run(makeRepo());
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /preflight passed/);
});

test('em dash fails', () => {
  const r = run(makeRepo({ 'a.md': Buffer.concat([Buffer.from('x '), EM, Buffer.from(' y\n')]) }));
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /Found em or en dashes/);
});

test('en dash fails', () => {
  const r = run(makeRepo({ 'a.md': Buffer.concat([Buffer.from('x '), EN, Buffer.from(' y\n')]) }));
  assert.notEqual(r.status, 0);
});

test('a dash in a file that also holds a NUL byte still fails', () => {
  const r = run(makeRepo({ 'a.md': Buffer.concat([Buffer.from('x '), EM, Buffer.from(' y\n'), Buffer.from([0])]) }));
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /Found em or en dashes/);
});

test('a syntax error in a .mjs under plugins/ fails', () => {
  const r = run(makeRepo({ 'plugins/workspace/hook.mjs': 'const = ;\n' }));
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /SyntaxError/);
});

test('a failing test in a tests/ subfolder fails', () => {
  const r = run(makeRepo({ 'tests/sub/deep.test.mjs': "import { test } from 'node:test'; import assert from 'node:assert'; test('x', () => assert.equal(1, 2));\n" }));
  assert.notEqual(r.status, 0);
});

test('a failing test outside tests/ fails', () => {
  const r = run(makeRepo({ 'plugins/workspace/x.test.mjs': "import { test } from 'node:test'; import assert from 'node:assert'; test('x', () => assert.equal(1, 2));\n" }));
  assert.notEqual(r.status, 0);
});

const FAILING = "import { test } from 'node:test'; import assert from 'node:assert'; test('x', () => assert.equal(1, 2));\n";

test('a failing test file with a space in its name still fails', () => {
  const r = run(makeRepo({ 'tests/my check.test.mjs': FAILING }));
  assert.notEqual(r.status, 0);
});

test('a syntax error in a file with a space in its name fails', () => {
  const r = run(makeRepo({ 'plugins/my hook.mjs': 'const = ;\n' }));
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /SyntaxError/);
});

test('a passing test file with a space in its name is run, not skipped', () => {
  const r = run(makeRepo({ 'tests/my check.test.mjs': "import { test } from 'node:test'; test('spaced-name-ran', () => {});\n" }));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /spaced-name-ran/);
});

test('invalid plugin JSON fails', () => {
  const r = run(makeRepo({ '.claude-plugin/marketplace.json': '{nope' }));
  assert.notEqual(r.status, 0);
});
