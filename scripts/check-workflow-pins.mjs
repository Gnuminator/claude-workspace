#!/usr/bin/env node
// Fails when a workflow or action pins another workflow or action to a commit sha that is not on the main
// branch of the repo it points at.
//
// Why: a sha pin keeps working while GitHub still holds an old pull request copy of a commit (refs/pull/*),
// even after a history rewrite removed the commit from main. When GitHub purges those copies the pin breaks
// and the workflow stops starting. This check catches that before it happens.
//
// What counts as OK: the pinned sha is main itself or an ancestor of main (GitHub compare status
// "identical" or "behind"). Anything else is a failure: "ahead", "diverged", no common ancestor, no such commit.
//
// Usage: node scripts/check-workflow-pins.mjs [directory]   (default: the current directory)
// Needs the `gh` CLI signed in (in Actions: set GH_TOKEN). Set PIN_CHECK_GH to use another command.
// When GitHub cannot be asked (no access to the target repo, no network), the pin is reported as
// "could not check" and the run fails, unless PIN_CHECK_UNREADABLE=warn, which prints a loud warning instead.
// That setting exists because the Actions token of one private repo cannot read another private repo.
// Plain Node, no packages.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const USES = /^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)["']?/;
const REMOTE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(\/[^@\s]*)?@([^\s]+)$/;
const FULL_SHA = /^[0-9a-f]{40}$/i;
const HEX = /^[0-9a-f]{7,39}$/i;

// Every `uses:` that points at another repo and is pinned by a hex ref. Returns [{file, line, repo, path, ref}].
export function findPins(text, file = '') {
  const out = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    if (/^\s*#/.test(raw)) return;
    const m = USES.exec(raw);
    if (!m) return;
    const r = REMOTE.exec(m[1]);
    if (!r) return; // local path (./...), docker://, or no @ref
    const ref = r[4];
    if (!FULL_SHA.test(ref) && !HEX.test(ref)) return; // tag or branch name: not a sha pin
    out.push({ file, line: i + 1, repo: `${r[1]}/${r[2]}`, path: r[3] || '', ref });
  });
  return out;
}

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else if (/\.ya?ml$/.test(name)) out.push(p);
  }
  return out;
}

// Ask GitHub whether `sha` is main or an ancestor of main in `repo`.
// Returns { state: 'ok' | 'bad' | 'unknown', detail }.
export function checkPin(pin, { gh = process.env.PIN_CHECK_GH || 'gh', branch = 'main' } = {}) {
  if (!FULL_SHA.test(pin.ref)) {
    return { state: 'bad', detail: `short sha "${pin.ref}": GitHub needs the full 40 character sha in uses:` };
  }
  let out;
  try {
    out = execFileSync(gh, ['api', `repos/${pin.repo}/compare/${branch}...${pin.ref}`, '--jq', '.status'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (e) {
    const msg = `${e.stdout || ''}${e.stderr || ''}${e.message || ''}`;
    if (/No common ancestor/i.test(msg)) return { state: 'bad', detail: `not on ${branch}: no common ancestor with ${branch} (old history)` };
    if (/No commit found/i.test(msg)) return { state: 'bad', detail: `no such commit in ${pin.repo}` };
    // Real GitHub answers a sha that does not exist with a plain 404 "Not Found", the same as a repo we cannot read.
    // So when the compare fails with 404, ask whether the repo itself is readable: if it is, the sha is missing.
    if (/HTTP 404|Not Found/i.test(msg)) {
      try {
        execFileSync(gh, ['api', `repos/${pin.repo}`, '--jq', '.full_name'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
        return { state: 'bad', detail: `no such commit in ${pin.repo} (the repo is readable, the sha is not found)` };
      } catch { /* repo not readable either: fall through to unknown */ }
    }
    return { state: 'unknown', detail: `could not ask GitHub: ${msg.trim().split('\n')[0].slice(0, 160)}` };
  }
  if (out === 'identical' || out === 'behind') return { state: 'ok', detail: out === 'identical' ? `is ${branch}` : `ancestor of ${branch}` };
  if (out === 'ahead' || out === 'diverged') return { state: 'bad', detail: `not on ${branch} (compare says ${out})` };
  return { state: 'unknown', detail: `unexpected answer from GitHub: "${out.slice(0, 80)}"` };
}

export function run(root, env = process.env) {
  const files = [...listFiles(join(root, '.github', 'workflows')), ...listFiles(join(root, '.github', 'actions'))];
  const pins = files.flatMap((f) => findPins(readFileSync(f, 'utf8'), relative(root, f)));
  if (files.length === 0) {
    console.log(`FAIL     no workflow files found under ${join(root, '.github')}. Wrong directory?`);
    return 1;
  }
  const warnOnly = env.PIN_CHECK_UNREADABLE === 'warn';
  let failed = 0;
  let warned = 0;
  const cache = new Map();
  for (const pin of pins) {
    const key = `${pin.repo}@${pin.ref}`;
    if (!cache.has(key)) cache.set(key, checkPin(pin));
    const res = cache.get(key);
    const where = `${pin.file}:${pin.line}  ${pin.repo}${pin.path}@${pin.ref.slice(0, 12)}`;
    if (res.state === 'ok') console.log(`ok       ${where}  (${res.detail})`);
    else if (res.state === 'bad') { failed++; console.log(`FAIL     ${where}  ${res.detail}`); }
    else if (warnOnly) { warned++; if (env.GITHUB_ACTIONS === 'true') console.log(`::warning file=${pin.file},line=${pin.line}::sha pin NOT CHECKED: ${res.detail}`); console.log(`WARNING  ${where}  ${res.detail}. NOT CHECKED here, run the check where GitHub can be reached.`); }
    else { failed++; console.log(`FAIL     ${where}  ${res.detail}`); }
  }
  console.log(`${pins.length} sha pin(s) checked, ${failed} failed, ${warned} not checked.`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exit(run(process.argv[2] || process.cwd()));
}
