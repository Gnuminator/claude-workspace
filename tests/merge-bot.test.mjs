// Tests for the merge bot's decision logic. Run: node --test tests/*.test.mjs
// The script lives inline in the reusable workflow, between two marker comments.
// This test pulls it out and runs it against a fake GitHub API, so what is tested
// is exactly what ships.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../.github/workflows/merge-bot.yml', import.meta.url), 'utf8').split('\n');
const start = yml.findIndex((l) => l.includes('// BEGIN merge-gate'));
const end = yml.findIndex((l) => l.includes('// END merge-gate'));
assert.ok(start > 0 && end > start, 'markers found in merge-bot.yml');
const indent = yml[start].match(/^ */)[0].length;
const SCRIPT = yml.slice(start, end + 1).map((l) => l.slice(indent)).join('\n');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const run = new AsyncFunction('github', 'context', 'core', 'process', SCRIPT);

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const AUTHOR = 'session_01AUTHORxxxxxxxxxxxxxxxx';
const REVIEWER = 'session_01REVIEWERyyyyyyyyyyyyyy';
const GOOD_REVIEW = `Review by auditor ${REVIEWER}: pass at ${SHA}. Findings: none open.`;

function scenario(over = {}) {
  const s = {
    pr: {
      number: 7, state: 'open', draft: false, mergeable: true,
      body: `Work by ${AUTHOR} for the thread cmsg_01THREAD`,
      head: { sha: SHA }, base: { ref: 'main' },
      labels: [{ name: 'ready-to-merge' }],
    },
    files: [{ filename: 'docs/foo.md' }],
    commits: [{ commit: { message: `Add foo\n\nClaude-Session: https://claude.ai/code/${AUTHOR}` } }],
    checks: [{ id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'success' }],
    comments: [{ id: 1, author_association: 'OWNER', body: GOOD_REVIEW }],
    behind_by: 0,
    behind_by_later: null, // what the second behind check sees, to simulate main moving just before the merge
    mainFiles: [], // files changed on main since the PR branched
    mainRuns: [], // finished runs of the post merge workflow on main, newest first
    workflowRuns: [{ name: 'CI', status: 'completed' }],
    mergeRefused: null,
    dispatchRefused: null,
    env: {},
    ...over,
  };
  s.posted = [];
  s.merged = [];
  s.dispatched = [];
  s.selfDispatched = [];
  return s;
}

async function exec(s) {
  const wrap = (data) => async () => ({ data });
  const github = {
    paginate: async (fn, params) => {
      const r = await fn(params);
      return Array.isArray(r.data) ? r.data : (r.data.check_runs || r.data.workflow_runs);
    },
    rest: {
      repos: {
        get: wrap({ default_branch: 'main' }),
        compareCommitsWithBasehead: async (p) => {
          if (p.basehead === `${SHA}...main`) {
            // The real API pages the commits, not the files: files come back whole on the first request, at most
            // 300, and a later page has no files at all. A caller that asks for a page gets none, like the real one.
            assert.equal(p.page, undefined, 'files are read from the first response only');
            return { data: { files: s.mainFiles.slice(0, 300) } };
          }
          assert.match(p.basehead, new RegExp(`^[a-z]+\\.\\.\\.${SHA}$`));
          s.behindCalls = (s.behindCalls || 0) + 1;
          const later = s.behindCalls > 1 && s.behind_by_later !== null;
          return { data: { behind_by: later ? s.behind_by_later : s.behind_by } };
        },
      },
      pulls: {
        list: wrap(s.prs || [s.pr]),
        get: async (p) => ({ data: (s.prs || [s.pr]).find((x) => x.number === p.pull_number) }),
        listFiles: wrap(s.files),
        listCommits: wrap(s.commits),
        merge: async (p) => {
          if (s.mergeRefused) throw new Error(s.mergeRefused);
          s.merged.push(p);
          return { data: { merged: true } };
        },
      },
      checks: { listForRef: wrap({ check_runs: s.checks }) },
      issues: {
        listComments: wrap(s.comments),
        createComment: async (p) => { s.posted.push(p.body); return { data: {} }; },
        get: async (p) => {
          if (s.issueReadRefused) throw new Error(s.issueReadRefused);
          return { data: (s.issues || {})[p.issue_number] || { state: 'open', labels: [] } };
        },
        removeLabel: async (p) => { (s.removedLabels = s.removedLabels || []).push([p.issue_number, p.name]); return { data: {} }; },
        update: async (p) => {
          if (s.issueUpdateRefused) throw new Error(s.issueUpdateRefused);
          (s.closed = s.closed || []).push([p.issue_number, p.state, p.state_reason]);
          return { data: {} };
        },
      },
      actions: {
        listWorkflowRuns: async (p) => {
          assert.equal(p.workflow_id, 'ci.yml');
          assert.equal(p.branch, 'main');
          // A merge starts a new main run (see createWorkflowDispatch). It shows as going for a few reads, then ends.
          if (s.newRun) {
            // A run just started may not be listed yet.
            s.newRun.reads = (s.newRun.reads || 0) + 1;
            if (s.newRun.reads <= (s.runHiddenReads || 0)) return { data: { workflow_runs: s.mainRuns } };
            s.newRun.polls += 1;
            if (s.newRun.polls > (s.runPolls ?? 2)) {
              s.newRun.status = s.runStaysQueued ? 'queued' : 'completed';
              s.newRun.conclusion = s.runStaysQueued ? null : (s.newRunConclusion || 'success');
            }
            return { data: { workflow_runs: [s.newRun, ...s.mainRuns] } };
          }
          return { data: { workflow_runs: s.mainRuns } };
        },
        listWorkflowRunsForRepo: async (p) => {
          assert.equal(p.head_sha, SHA, 'workflow runs are looked up by the head sha');
          return { data: { workflow_runs: s.workflowRuns } };
        },
        createWorkflowDispatch: async (p) => {
          if (p.workflow_id === 'merge-bot.yml') {
            // The bot starting its own next run: it is not a main CI run and must not look like one.
            s.selfDispatched.push(p);
            if (s.selfDispatchRefused) throw new Error(s.selfDispatchRefused);
            return { data: {} };
          }
          if (s.dispatchRefused) throw new Error(s.dispatchRefused);
          s.dispatched.push(p);
          s.newRun = { id: 1000, status: 'queued', conclusion: null, polls: 0 };
          return { data: {} };
        },
      },
    },
  };
  const context = { repo: { owner: 'o', repo: 'r' } };
  const core = { info() {}, warning() {} };
  const env = {
    MB_LABEL: 'ready-to-merge',
    MB_BLOCK_LABELS: 'needs-owner\nmajor-release\nhold',
    MB_PROTECTED_PATHS: 'docs/operating-model.md\nCLAUDE.md\n.github/workflows/',
    MB_MERGE_METHOD: 'merge',
    MB_IGNORE_CHECKS: 'merge bot',
    MB_POST_WORKFLOW: 'ci.yml',
    MB_DRY_RUN: 'false',
    MB_WAIT_STEP_MS: '1',
    MB_WAIT_GRACE_MS: '60',
    MB_WAIT_MAX_MS: '400',
    GITHUB_WORKFLOW_REF: 'o/r/.github/workflows/merge-bot.yml@refs/heads/main',
    ...s.env,
  };
  await run(github, context, core, { env });
  return s;
}

test('merges when CI, review at the same sha, and up-to-date branch all hold', async () => {
  const s = await exec(scenario());
  assert.equal(s.merged.length, 1);
  assert.equal(s.merged[0].sha, SHA, 'merge is pinned to the reviewed sha');
  assert.equal(s.merged[0].merge_method, 'merge');
  assert.equal(s.dispatched.length, 1, 'main checks are started after the merge');
  assert.equal(s.dispatched[0].workflow_id, 'ci.yml');
  assert.match(s.posted.at(-1), /Merged \(merge\)/);
  assert.match(s.posted.at(-1), new RegExp(SHA));
});

test('accepts a review wrapped in backticks as in the PR template', async () => {
  const s = await exec(scenario({ comments: [{ id: 1, author_association: 'OWNER', body: 'Looks good.\n\n`' + GOOD_REVIEW + '`' }] }));
  assert.equal(s.merged.length, 1);
});

test('ignores PRs without the label', async () => {
  const s = scenario();
  s.pr.labels = [];
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.equal(s.posted.length, 0);
});

test('draft is not merged', async () => {
  const s = scenario();
  s.pr.draft = true;
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /draft/);
});

test('no review comment: not merged, says what is missing', async () => {
  const s = await exec(scenario({ comments: [] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /No `Review by/);
});

test('review of an older sha does not count', async () => {
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by auditor ${REVIEWER}: pass at ${OLD}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
});

test('a later "not yet" for the same sha overrides an earlier pass', async () => {
  const s = await exec(scenario({
    comments: [
      { id: 1, author_association: 'OWNER', body: GOOD_REVIEW },
      { id: 2, author_association: 'OWNER', body: `Review by auditor ${REVIEWER}: not yet at ${SHA}. Findings: broken link.` },
    ],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /not yet/);
});

test('a pass named after the authoring session is refused', async () => {
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by self ${AUTHOR}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /different session must review/);
});

test('a self review does not erase a valid review by someone else', async () => {
  const s = await exec(scenario({
    comments: [
      { id: 1, author_association: 'OWNER', body: GOOD_REVIEW },
      { id: 2, author_association: 'OWNER', body: `Review by self ${AUTHOR}: pass at ${SHA}. Findings: none open.` },
    ],
  }));
  assert.equal(s.merged.length, 1);
});

test('a reviewer name without a full session id is refused', async () => {
  for (const name of ['reviewer 6', 'auditor session_01SHORT', 'reviewer', 'session_', 'auditor cmsg_01REVIEWERyyyyyyyyyyyyyy']) {
    const s = await exec(scenario({
      comments: [{ id: 1, author_association: 'OWNER', body: `Review by ${name}: pass at ${SHA}. Findings: none open.` }],
    }));
    assert.equal(s.merged.length, 0, name);
    assert.match(s.posted[0], /no full session id/, name);
  }
});

test('a cut-down copy of the author session id is refused as a self review', async () => {
  const cut = AUTHOR.slice(0, 'session_'.length + 20);
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by self ${cut}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /different session must review/);
});

test('the same author id in a different case is still a self review', async () => {
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by self ${AUTHOR.toUpperCase().replace('SESSION_', 'session_')}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
});

test('a name that carries the author id next to a made up id is refused', async () => {
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by ${REVIEWER} and ${AUTHOR}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
});

test('a PR that names no author session id cannot be merged by the bot', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: 'No link here, only cmsg_01THREAD' },
    commits: [{ commit: { message: 'Add foo' } }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /name no author session id/);
});

test('a stray word like session_id in the PR text does not count as an author session', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: 'uses the session_id field' },
    commits: [{ commit: { message: 'Add foo' } }],
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by self ${AUTHOR}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /name no author session id/);
});

test('a self pass after a not yet does not clear the not yet', async () => {
  const s = await exec(scenario({
    comments: [
      { id: 1, author_association: 'OWNER', body: `Review by auditor ${REVIEWER}: not yet at ${SHA}. Findings: broken.` },
      { id: 2, author_association: 'OWNER', body: `Review by self ${AUTHOR}: pass at ${SHA}. Findings: none open.` },
    ],
  }));
  assert.equal(s.merged.length, 0);
});

test('the author session id in a commit message alone is enough to catch a self review', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: 'Empty body' },
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by self ${AUTHOR}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /different session must review/);
});

test('comments from outsiders do not count', async () => {
  const s = await exec(scenario({ comments: [{ id: 1, author_association: 'NONE', body: GOOD_REVIEW }] }));
  assert.equal(s.merged.length, 0);
});

test('CI failing blocks', async () => {
  const s = await exec(scenario({ checks: [{ id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'failure' }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /ended as failure/);
});

test('CI still running waits', async () => {
  const s = await exec(scenario({ checks: [{ id: 1, name: 'preflight / preflight', status: 'in_progress', conclusion: null }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /still running/);
});

test('no CI at all waits, so an untested commit is never merged', async () => {
  const s = await exec(scenario({ checks: [] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /No CI check/);
});

test('the bot does not wait for its own check run', async () => {
  const s = await exec(scenario({
    checks: [
      { id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'success' },
      { id: 2, name: 'merge / Merge bot', status: 'in_progress', conclusion: null },
    ],
  }));
  assert.equal(s.merged.length, 1);
});

test('only the newest run of a re-run check counts', async () => {
  const s = await exec(scenario({
    checks: [
      { id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'failure' },
      { id: 5, name: 'preflight / preflight', status: 'completed', conclusion: 'success' },
    ],
  }));
  assert.equal(s.merged.length, 1);
});

test('a workflow still running with no check run yet blocks the merge', async () => {
  const s = await exec(scenario({ workflowRuns: [{ name: 'CI', status: 'completed' }, { name: 'Slow tests', status: 'queued' }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /workflow is still running/);
});

test('only skipped or neutral checks is not a pass', async () => {
  const s = await exec(scenario({ checks: [{ id: 1, name: 'a', status: 'completed', conclusion: 'skipped' }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /nothing has really been checked/);
});

test('cancelled, timed out, action required and stale checks all block', async () => {
  for (const conclusion of ['cancelled', 'timed_out', 'action_required', 'stale']) {
    const s = await exec(scenario({ checks: [{ id: 1, name: 'a', status: 'completed', conclusion }] }));
    assert.equal(s.merged.length, 0, conclusion);
  }
});

test('mergeable unknown after retries waits instead of merging', async () => {
  const s = scenario();
  s.pr.mergeable = null;
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => realSetTimeout(fn, 0);
  try { await exec(s); } finally { globalThis.setTimeout = realSetTimeout; }
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /not yet worked out/);
});

test('branch behind main is not merged', async () => {
  const s = await exec(scenario({ behind_by: 2 }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /2 commit\(s\) behind/);
});

const BEHIND_OK = { MB_ALLOW_BEHIND: 'true' };

test('behind main with no overlapping file is merged when allowed, and the comment says so', async () => {
  const s = await exec(scenario({ behind_by: 3, mainFiles: [{ filename: 'docs/other.md' }, { filename: 'a/b.md' }], env: BEHIND_OK }));
  assert.equal(s.merged.length, 1);
  assert.equal(s.merged[0].sha, SHA);
  assert.match(s.posted.at(-1), /3 commit\(s\) behind/);
  assert.match(s.posted.at(-1), /none of the 2 file\(s\)/);
});

test('behind main with an overlapping file is not merged even when allowed', async () => {
  const s = await exec(scenario({ behind_by: 3, mainFiles: [{ filename: 'docs/foo.md' }], env: BEHIND_OK }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /`docs\/foo\.md` changed on both/);
});

test('a rename on main of a file the PR changes counts as overlap', async () => {
  const s = await exec(scenario({ behind_by: 1, mainFiles: [{ filename: 'docs/new.md', previous_filename: 'docs/foo.md' }], env: BEHIND_OK }));
  assert.equal(s.merged.length, 0);
});

test('behind main is still refused when the allowance is off', async () => {
  const s = await exec(scenario({ behind_by: 1, mainFiles: [], env: { MB_ALLOW_BEHIND: 'false' } }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /1 commit\(s\) behind/);
});

test('300 or more files changed on main counts as behind, because the API cuts the list at 300', async () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ filename: `x/${i}.md` }));
  const s = await exec(scenario({ behind_by: 5, mainFiles: many(300), env: BEHIND_OK }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /too many to check/);
  const over = await exec(scenario({ behind_by: 5, mainFiles: many(450), env: BEHIND_OK }));
  assert.equal(over.merged.length, 0, 'a list the API cut to 300 is still too many');
});

test('299 files on main with no overlap is still checked and merged', async () => {
  const many = Array.from({ length: 299 }, (_, i) => ({ filename: `x/${i}.md` }));
  const s = await exec(scenario({ behind_by: 5, mainFiles: many, env: BEHIND_OK }));
  assert.equal(s.merged.length, 1);
});

test('a main run that is still going pauses merges when the freeze is on', async () => {
  const s = await exec(scenario({ mainRuns: [{ status: 'in_progress', conclusion: null }, { status: 'completed', conclusion: 'success' }], env: { MB_FREEZE_RED: 'true' } }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /still going/);
});

function twoPrs(over = {}) {
  const s = scenario({ env: { MB_FREEZE_RED: 'true' }, ...over });
  s.prs = [s.pr, { ...s.pr, number: 8, labels: [{ name: 'ready-to-merge' }] }];
  return s;
}

test('with the freeze on, the bot waits for the main run a merge started and then merges the next PR', async () => {
  const s = twoPrs();
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7, 8]);
  assert.equal(s.dispatched.length, 2, 'each merge starts the main checks');
});

test('with the freeze on, a red main run after a merge stops the run', async () => {
  const s = twoPrs({ newRunConclusion: 'failure' });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
});

test('with the freeze on, a main run that is not listed yet is waited for, not skipped', async () => {
  const red = twoPrs({ newRunConclusion: 'failure', runHiddenReads: 2 });
  await exec(red);
  assert.deepEqual(red.merged.map((m) => m.pull_number), [7], 'the red run that appeared late still stops the run');
  const green = twoPrs({ runHiddenReads: 2 });
  await exec(green);
  assert.deepEqual(green.merged.map((m) => m.pull_number), [7, 8], 'a green run that appeared late lets the next PR go');
});

test('with the freeze on, an older green main run never stands in for the one the merge started', async () => {
  // The old run (id 5) is green and finished before the merge. The new run never shows up, so the bot must stop.
  const s = twoPrs({ mainRuns: [{ id: 5, status: 'completed', conclusion: 'success' }], runHiddenReads: 100000 });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
});

test('with the freeze on, no new merge starts after the time budget', async () => {
  const s = twoPrs({ env: { MB_FREEZE_RED: 'true', MB_BUDGET_MS: '-1' } });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('with the freeze on, a main run still going at the time limit stops the run', async () => {
  const s = twoPrs({ runStaysQueued: true });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
});

test('a run that stops early with a PR still waiting starts its own next run', async () => {
  const s = twoPrs({ runStaysQueued: true });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
  assert.deepEqual(s.selfDispatched, [{ owner: 'o', repo: 'r', workflow_id: 'merge-bot.yml', ref: 'main' }]);
});

test('the time budget running out after a merge starts the next run too', async () => {
  const s = twoPrs({ env: { MB_FREEZE_RED: 'true', MB_BUDGET_MS: '100', MB_WAIT_STEP_MS: '120' } });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
  assert.equal(s.selfDispatched.length, 1);
});

test('no next run when the last PR was merged, when main is red, when nothing was merged, or in a dry run', async () => {
  const last = scenario({ env: { MB_FREEZE_RED: 'true' }, runStaysQueued: true });
  await exec(last);
  assert.equal(last.selfDispatched.length, 0, 'nothing is waiting after the only PR');
  const red = twoPrs({ newRunConclusion: 'failure' });
  await exec(red);
  assert.equal(red.selfDispatched.length, 0, 'a red main run waits for a fix, not for a rerun');
  const none = twoPrs({ env: { MB_FREEZE_RED: 'true', MB_BUDGET_MS: '-1' } });
  await exec(none);
  assert.equal(none.selfDispatched.length, 0, 'no progress, so no rerun (this stops a loop)');
  const dry = twoPrs({ runStaysQueued: true, env: { MB_FREEZE_RED: 'true', MB_DRY_RUN: 'true' } });
  await exec(dry);
  assert.equal(dry.selfDispatched.length, 0);
});

test('a refused or impossible self dispatch does not break the run', async () => {
  const refused = twoPrs({ runStaysQueued: true, selfDispatchRefused: 'no' });
  await exec(refused);
  assert.deepEqual(refused.merged.map((m) => m.pull_number), [7]);
  const unknown = twoPrs({ runStaysQueued: true, env: { MB_FREEZE_RED: 'true', GITHUB_WORKFLOW_REF: '' } });
  await exec(unknown);
  assert.equal(unknown.selfDispatched.length, 0);
});

test('with the freeze on, a main run that could not be started stops the run', async () => {
  const s = twoPrs({ dispatchRefused: 'no workflow_dispatch' });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
});

test('without the freeze, two qualifying PRs are both merged', async () => {
  const s = scenario();
  s.prs = [s.pr, { ...s.pr, number: 8, labels: [{ name: 'ready-to-merge' }] }];
  await exec(s);
  assert.equal(s.merged.length, 2);
});

test('main moving just before the merge onto a PR file stops the merge', async () => {
  const s = scenario({ behind_by: 0, behind_by_later: 1, mainFiles: [{ filename: 'docs/foo.md' }], env: BEHIND_OK });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /Just before the merge/);
});

test('red main pauses merges when the freeze is on', async () => {
  const s = await exec(scenario({ mainRuns: [{ conclusion: 'failure' }], env: { MB_FREEZE_RED: 'true' } }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /Merges are paused/);
});

test('red main does not pause merges when the freeze is off', async () => {
  const s = await exec(scenario({ mainRuns: [{ conclusion: 'failure' }] }));
  assert.equal(s.merged.length, 1);
});

test('the fixes-main label lets a PR merge while main is red', async () => {
  const s = scenario({ mainRuns: [{ conclusion: 'failure' }], env: { MB_FREEZE_RED: 'true' } });
  s.pr.labels.push({ name: 'fixes-main' });
  await exec(s);
  assert.equal(s.merged.length, 1);
});

test('the freeze looks past cancelled runs and lifts when the latest finished run is green', async () => {
  const s = await exec(scenario({ mainRuns: [{ conclusion: 'cancelled' }, { conclusion: 'success' }, { conclusion: 'failure' }], env: { MB_FREEZE_RED: 'true' } }));
  assert.equal(s.merged.length, 1);
});

test('merge conflicts are not merged', async () => {
  const s = scenario();
  s.pr.mergeable = false;
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /conflicts/);
});

for (const file of ['docs/operating-model.md', 'CLAUDE.md', '.github/workflows/merge-bot.yml', '.github/workflows/ci.yml']) {
  test(`ask-first path ${file} is left for the owner`, async () => {
    const s = await exec(scenario({ files: [{ filename: 'docs/foo.md' }, { filename: file }] }));
    assert.equal(s.merged.length, 0);
    assert.match(s.posted[0], /The owner merges this one by hand/);
  });
}

test('renaming a protected file away is also caught', async () => {
  const s = await exec(scenario({ files: [{ filename: 'docs/old.md', previous_filename: 'docs/operating-model.md' }] }));
  assert.equal(s.merged.length, 0);
});

const DEL = { MB_PROTECTED_DELETE_PATHS: 'tests/\ncontent/tests/\nscripts/keep-me.mjs' };

test('deleting a test file is left for the owner', async () => {
  const s = await exec(scenario({ files: [{ filename: 'tests/a.test.mjs', status: 'removed' }], env: DEL }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /delete-protected/);
  assert.match(s.posted[0], /The owner merges this one by hand/);
});

test('deleting a single named file is left for the owner', async () => {
  const s = await exec(scenario({ files: [{ filename: 'scripts/keep-me.mjs', status: 'removed' }], env: DEL }));
  assert.equal(s.merged.length, 0);
});

test('renaming a test file away is a deletion', async () => {
  const s = await exec(scenario({ files: [{ filename: 'docs/moved.md', previous_filename: 'content/tests/x.py', status: 'renamed' }], env: DEL }));
  assert.equal(s.merged.length, 0);
});

test('adding or editing a test file is still merged by the bot', async () => {
  const s = await exec(scenario({ files: [{ filename: 'tests/new.test.mjs', status: 'added' }, { filename: 'tests/old.test.mjs', status: 'modified' }, { filename: 'content/tests/t.py', status: 'added' }], env: DEL }));
  assert.equal(s.merged.length, 1);
});

test('deleting a file outside the delete-protected paths is still merged by the bot', async () => {
  const s = await exec(scenario({ files: [{ filename: 'docs/old.md', status: 'removed' }, { filename: 'scripts/other.mjs', status: 'removed' }], env: DEL }));
  assert.equal(s.merged.length, 1);
});

test('with no delete-protected paths set, deletions are not blocked', async () => {
  const s = await exec(scenario({ files: [{ filename: 'tests/a.test.mjs', status: 'removed' }] }));
  assert.equal(s.merged.length, 1);
});

test('a path that only looks similar is not protected', async () => {
  const s = await exec(scenario({ files: [{ filename: 'docs/operating-model.md.bak' }, { filename: 'docs/CLAUDE.md.txt' }, { filename: '.github/pull_request_template.md' }] }));
  assert.equal(s.merged.length, 1);
});

test('block labels stop the bot', async () => {
  for (const name of ['needs-owner', 'major-release', 'hold']) {
    const s = scenario();
    s.pr.labels.push({ name });
    await exec(s);
    assert.equal(s.merged.length, 0, name);
    assert.match(s.posted[0], /the owner decides/);
  }
});

test('PR aimed at another branch is not merged', async () => {
  const s = scenario();
  s.pr.base.ref = 'release';
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('does not repeat the same message', async () => {
  const first = await exec(scenario({ comments: [] }));
  const again = await exec(scenario({ comments: [{ id: 9, author_association: 'NONE', body: first.posted[0] }] }));
  assert.equal(again.posted.length, 0);
});

test('dry run neither comments nor merges', async () => {
  const s = await exec(scenario({ env: { MB_DRY_RUN: 'true' } }));
  assert.equal(s.merged.length, 0);
  assert.equal(s.posted.length, 0);
});

test('GitHub refusing the merge is reported, not thrown', async () => {
  const s = await exec(scenario({ mergeRefused: 'Head branch was modified' }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /Merge refused/);
});

test('failure to start main checks is reported in the merge comment', async () => {
  const s = await exec(scenario({ dispatchRefused: 'no workflow_dispatch' }));
  assert.equal(s.merged.length, 1);
  assert.match(s.posted.at(-1), /Could not start `ci.yml`/);
});

test('empty post-merge workflow skips the dispatch', async () => {
  const s = await exec(scenario({ env: { MB_POST_WORKFLOW: '' } }));
  assert.equal(s.merged.length, 1);
  assert.equal(s.dispatched.length, 0);
});

test('text from the PR is never shown with backticks or newlines that could break the comment', async () => {
  const s = await exec(scenario({ checks: [{ id: 1, name: 'evil`\n@someone', status: 'completed', conclusion: 'failure' }] }));
  assert.ok(!/evil`/.test(s.posted[0]));
});

// Closing the issues a merged PR names (4 Dec 2026): a GITHUB_TOKEN merge does not close them by itself.
const CLOSING_BODY = `Work by ${AUTHOR}\n\nCloses #11\nFixes #12\nCloses #13 is NOT done, see below\nRefs #14\n`;

test('close-issues off (default): nothing is closed', async () => {
  const s = await exec(scenario({ pr: { ...scenario().pr, body: CLOSING_BODY } }));
  assert.equal(s.merged.length, 1);
  assert.equal(s.closed, undefined);
});

test('close-issues on: closes only issues named by an exact Closes/Fixes line, drops status labels, comments once', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: CLOSING_BODY },
    issues: { 11: { state: 'open', labels: [{ name: 'status:in-review' }, { name: 'priority:1' }] }, 12: { state: 'closed', labels: [] } },
    env: { MB_CLOSE_ISSUES: 'true' },
  }));
  assert.equal(s.merged.length, 1);
  assert.deepEqual(s.closed, [[11, 'closed', 'completed']], 'only #11: #12 is already closed, #13 is a sentence, #14 is Refs');
  assert.deepEqual(s.removedLabels, [[11, 'status:in-review']]);
  assert.equal(s.posted.filter((b) => /^Closed by the merge bot: PR #7 merged\.$/.test(b)).length, 1);
});

test('close-issues on: a refused close (no issues write) never undoes the merge', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: CLOSING_BODY },
    issueReadRefused: 'Resource not accessible by integration',
    env: { MB_CLOSE_ISSUES: 'true' },
  }));
  assert.equal(s.merged.length, 1);
  assert.equal(s.closed, undefined);
});

test('close-issues on: trailing period, list dash and bracket note count, like the m365 planner sweep', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: 'Closes #21.\n- Closes #22 (split from #7).\nCloses #23 is NOT done\n' },
    env: { MB_CLOSE_ISSUES: 'true' },
  }));
  assert.deepEqual(s.closed.map((c) => c[0]), [21, 22]);
});

test('close-issues on: a pull request number in Closes is left alone', async () => {
  const s = await exec(scenario({
    pr: { ...scenario().pr, body: 'Closes #11\n' },
    issues: { 11: { state: 'open', labels: [], pull_request: {} } },
    env: { MB_CLOSE_ISSUES: 'true' },
  }));
  assert.equal(s.closed, undefined);
});
