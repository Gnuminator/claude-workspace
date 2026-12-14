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
        // s.contents maps "ref:path" to the file text. A missing key is a 404, a value of Error is any other failure.
        getContent: async (p) => {
          const v = (s.contents || {})[`${p.ref}:${p.path}`];
          if (v === undefined) throw Object.assign(new Error('Not Found'), { status: 404 });
          if (v instanceof Error) throw v;
          if (Array.isArray(v)) return { data: v }; // a folder listing
          return { data: { type: 'file', encoding: 'base64', content: Buffer.from(v, 'utf8').toString('base64') } };
        },
        // One commit on main, read alone. s.commitFiles maps a commit sha to its files; a page is 100 files.
        getCommit: async (p) => {
          const all = (s.commitFiles || {})[p.ref];
          if (!all) throw new Error('no such commit');
          return { data: { files: all.slice((p.page - 1) * 100, p.page * 100) } };
        },
        compareCommitsWithBasehead: async (p) => {
          // Decision 0015: s.compare maps "old...new" in another repo to a status, or to an Error.
          if (s.compare && p.owner === 'Org') {
            const v = s.compare[p.basehead];
            if (v === undefined || v instanceof Error) throw v || new Error('no such compare');
            return { data: { status: v } };
          }
          // Decision 0014: merges on main that no green main run covers yet, counted from the head of the latest green run.
          if (/^c{40}\.\.\.main$/.test(p.basehead)) {
            if (s.uncoveredFails) throw new Error(s.uncoveredFails);
            return { data: { ahead_by: s.uncovered ?? 0 } };
          }
          if (p.basehead === `${SHA}...main`) {
            // The real API pages the commits, not the files: files come back whole on the first request, at most
            // 300, and a later page has no files at all. A caller that asks for a page gets none, like the real one.
            assert.equal(p.page, undefined, 'files are read from the first response only');
            return { data: { files: s.mainFiles.slice(0, 300), commits: s.mainCommits || [], ahead_by: (s.mainCommits || []).length + (s.mainCommitsCut || 0) } };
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
        listFiles: async (p) => ({ data: (s.filesByPr || {})[p.pull_number] || s.files }),
        listCommits: wrap(s.commits),
        merge: async (p) => {
          if (s.mergeRefused) throw new Error(s.mergeRefused);
          s.merged.push(p);
          s.uncovered = (s.uncovered ?? 0) + 1; // each merge is one more commit that no green main run covers yet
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
    assert.match(s.posted[0], /no valid reviewer id/, name);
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

const PREFLIGHT_OK = { id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'success' };

test('a red informational check does not stop the merge', async () => {
  const s = await exec(scenario({
    checks: [PREFLIGHT_OK, { id: 2, name: 'live-check', status: 'completed', conclusion: 'failure' }],
    env: { MB_INFORMATIONAL_CHECKS: 'live-check' },
  }));
  assert.equal(s.merged.length, 1);
});

test('the same red check blocks when it is not listed as informational', async () => {
  const s = await exec(scenario({
    checks: [PREFLIGHT_OK, { id: 2, name: 'live-check', status: 'completed', conclusion: 'failure' }],
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /live-check` ended as failure/);
});

test('an informational check that is still running does not hold the merge', async () => {
  const s = await exec(scenario({
    checks: [PREFLIGHT_OK, { id: 2, name: 'live-check', status: 'in_progress', conclusion: null }],
    env: { MB_INFORMATIONAL_CHECKS: 'Live-Check' },
  }));
  assert.equal(s.merged.length, 1);
});

test('a failing preflight still blocks when live-check is informational', async () => {
  const s = await exec(scenario({
    checks: [{ id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'failure' }, { id: 2, name: 'live-check', status: 'completed', conclusion: 'success' }],
    env: { MB_INFORMATIONAL_CHECKS: 'live-check' },
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /preflight \/ preflight` ended as failure/);
});

test('informational matching is exact: a longer name containing the entry still counts', async () => {
  const s = await exec(scenario({
    checks: [PREFLIGHT_OK, { id: 2, name: 'live-check-extra', status: 'completed', conclusion: 'failure' }],
    env: { MB_INFORMATIONAL_CHECKS: 'live-check' },
  }));
  assert.equal(s.merged.length, 0);
});

test('a workflow prefix on the check name is allowed for an informational entry', async () => {
  const s = await exec(scenario({
    checks: [PREFLIGHT_OK, { id: 2, name: 'Live check / live-check', status: 'completed', conclusion: 'failure' }],
    env: { MB_INFORMATIONAL_CHECKS: 'live-check' },
  }));
  assert.equal(s.merged.length, 1);
});

test('only informational checks is not CI: the bot still waits', async () => {
  const s = await exec(scenario({
    checks: [{ id: 2, name: 'live-check', status: 'completed', conclusion: 'success' }],
    env: { MB_INFORMATIONAL_CHECKS: 'live-check' },
  }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /No CI check/);
});

test('a malformed informational list refuses every PR (fails closed)', async () => {
  for (const bad of ['live-check\n.*', 'live-check\n*', 'live`check', '...', 'a'.repeat(101), 'live-check; rm']) {
    const s = await exec(scenario({
      checks: [PREFLIGHT_OK, { id: 2, name: 'live-check', status: 'completed', conclusion: 'failure' }],
      env: { MB_INFORMATIONAL_CHECKS: bad },
    }));
    assert.equal(s.merged.length, 0, JSON.stringify(bad));
    assert.match(s.posted[0], /informational-checks/);
  }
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

// Decision 0012: with 300 or more files on main, the bot reads each commit on its own instead of giving up.
const fileList = (prefix, n) => Array.from({ length: n }, (_, i) => ({ filename: `${prefix}/${i}.json` }));
function bigMain(over = {}) {
  const c = (id) => ({ sha: id.repeat(40).slice(0, 40), parents: [{}] });
  const commits = [c('1'), c('2'), c('3')];
  const commitFiles = { [commits[0].sha]: fileList('content/kb/a', 150), [commits[1].sha]: fileList('content/kb/b', 150), [commits[2].sha]: fileList('content/kb/c', 40) };
  return scenario({ behind_by: 3, mainFiles: fileList('content/kb/a', 340), mainCommits: commits, commitFiles, env: BEHIND_OK, ...over });
}

test('300 or more files on main without overlap is merged by reading each commit', async () => {
  const s = await exec(bigMain());
  assert.equal(s.merged.length, 1);
  assert.match(s.posted.at(-1), /3 commit\(s\) behind/);
});

test('300 or more files on main with an overlap found in a later page of one commit is not merged', async () => {
  const s = bigMain();
  s.commitFiles[Object.keys(s.commitFiles)[0]][149] = { filename: 'docs/foo.md' };
  const r = await exec(s);
  assert.equal(r.merged.length, 0);
  assert.match(r.posted[0], /`docs\/foo.md` changed on both/);
});

test('300 or more files on main with a guardrail path among them is not merged', async () => {
  const s = bigMain();
  s.commitFiles[Object.keys(s.commitFiles)[2]][0] = { filename: '.github/workflows/ci.yml' };
  const r = await exec(s);
  assert.equal(r.merged.length, 0);
  assert.match(r.posted[0], /guardrail path/);
});

test('a guardrail path changed on main stops a behind PR even in the small case', async () => {
  const s = await exec(scenario({ behind_by: 1, mainFiles: [{ filename: 'CLAUDE.md' }], env: BEHIND_OK }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /guardrail path/);
});

test('300 or more files on main with more commits than were listed is not merged', async () => {
  const r = await exec(bigMain({ mainCommitsCut: 5 }));
  assert.equal(r.merged.length, 0);
  assert.match(r.posted[0], /too many to check/);
});

test('300 or more files on main with a merge commit among the commits is not merged', async () => {
  const s = bigMain();
  s.mainCommits[1].parents = [{}, {}];
  const r = await exec(s);
  assert.equal(r.merged.length, 0);
});

test('300 or more files on main with a commit that cannot be read is not merged', async () => {
  const s = bigMain();
  delete s.commitFiles[Object.keys(s.commitFiles)[1]];
  const r = await exec(s);
  assert.equal(r.merged.length, 0);
  assert.match(r.posted[0], /Could not list/);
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

// ---- Decision 0009: the reviewer id rule and the pin rule ----

const RV = 'rv_' + 'ab12cd34ef56ab12cd34ef56';

test('a reviewer may sign with a self-made rv_ token that is not in the PR', async () => {
  const s = await exec(scenario({
    comments: [{ id: 1, author_association: 'OWNER', body: `Review by reviewer ${RV}: pass at ${SHA}. Findings: none open.` }],
  }));
  assert.equal(s.merged.length, 1);
});

test('an rv_ token that also appears in the PR body or a commit is a self review', async () => {
  for (const where of ['body', 'commit']) {
    const s = scenario({ comments: [{ id: 1, author_association: 'OWNER', body: `Review by reviewer ${RV}: pass at ${SHA}. Findings: none open.` }] });
    if (where === 'body') s.pr.body += ` ${RV}`;
    else s.commits.push({ commit: { message: `x\n\nReviewed-by ${RV.toUpperCase().replace('RV_', 'rv_')}` } });
    await exec(s);
    assert.equal(s.merged.length, 0, where);
    assert.match(s.posted[0], /matches the session that wrote this PR/, where);
  }
});

test('a too short or non hex rv_ token is not a reviewer id', async () => {
  for (const name of ['reviewer rv_abc123', 'reviewer rv_zzzzzzzzzzzzzzzzzzzzzzzz']) {
    const s = await exec(scenario({ comments: [{ id: 1, author_association: 'OWNER', body: `Review by ${name}: pass at ${SHA}. Findings: none open.` }] }));
    assert.equal(s.merged.length, 0, name);
    assert.match(s.posted[0], /no valid reviewer id/, name);
  }
});

// Decision 0006 update (Dec 13): reviewer id shape, and author ids hidden in the title, branch or commit names.
test('a made-up session id of the wrong length (the m365 PR 46 case) is refused', async () => {
  const s = await exec(scenario({ comments: [{ id: 1, author_association: 'OWNER', body: `Review by x session_01Rv46HybReviewThread: pass at ${SHA}. Findings: none open.` }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /no valid reviewer id/);
});

test('an rv_ token with fewer than 24 hex digits is refused', async () => {
  const s = await exec(scenario({ comments: [{ id: 1, author_association: 'OWNER', body: `Review by x rv_ab12cd34ef56ab12cd34ef5: pass at ${SHA}. Findings: none open.` }] }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /no valid reviewer id/);
});

test('a reviewer id found in the PR title, branch name or a commit author name is a self review', async () => {
  for (const where of ['title', 'branch', 'author', 'committer']) {
    const s = scenario({ comments: [{ id: 1, author_association: 'OWNER', body: `Review by reviewer ${RV}: pass at ${SHA}. Findings: none open.` }] });
    if (where === 'title') s.pr.title = `Fix ${RV}`;
    if (where === 'branch') s.pr.head.ref = `claude/${RV}`;
    if (where === 'author') s.commits[0].commit.author = { name: RV };
    if (where === 'committer') s.commits[0].commit.committer = { name: RV };
    await exec(s);
    assert.equal(s.merged.length, 0, where);
    assert.match(s.posted[0], /matches the session that wrote this PR/, where);
  }
});

// The pin rule is a pure function between two markers, tested on its own with hostile input.
const pinStart = yml.findIndex((l) => l.includes('// BEGIN pin-rule'));
const pinEnd = yml.findIndex((l) => l.includes('// END pin-rule'));
assert.ok(pinStart > 0 && pinEnd > pinStart, 'pin-rule markers found');
const pinSrc = yml.slice(pinStart, pinEnd + 1).map((l) => l.slice(indent)).join('\n');
const pinProblem = new Function('clean', `${pinSrc}\nreturn pinProblem;`)((x) => String(x).replace(/[`\r\n]/g, ' ').trim());

const DIR = 'content/kb/pins/';
const COMMIT = 'c'.repeat(40);
const repoPin = (over = {}) => ({
  schema: 'source-pin/1', type: 'source-pin', id: 'docs-aaaa', repo: 'MicrosoftDocs/entra-docs', branch: 'main', commit: COMMIT,
  retrieved: '2026-12-03', lastSeenLive: '2026-12-03', status: 'live', pathScope: ['a/b', 'c'], licence: 'CC-BY-4.0', licenceCheck: 'read',
  licenceUrl: 'https://example.invalid/L', attribution: { credit: 'x' }, storage: 's', notes: 'n', created: '2026-12-03', ...over,
});
const livePin = (over = {}) => ({
  schema: 'source-pin/1', type: 'source-pin', id: 'live-1', pinKind: 'live-capture', pages: [{ url: 'https://learn.microsoft.com/intune/a', msDate: '2026-11-13' }],
  fetchedAt: '2026-12-09', sha256: 'f'.repeat(64), storage: 'private', status: 'live', pathScope: ['plain-live-text-1.md'], licence: 'not-yet-known',
  licenceCheck: 'assumption', attribution: { credit: 'x', sourceUrl: 'https://learn.microsoft.com/' }, notes: 'n', created: '2026-12-09', ...over,
});
const mod = (name) => ({ filename: DIR + name, status: 'modified' });
const check = (file, base, head) => pinProblem(DIR, file, base === null ? null : JSON.stringify(base), typeof head === 'string' ? head : JSON.stringify(head));

test('pin rule: adding paths to an existing repo pin is allowed', () => {
  assert.equal(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: ['c', 'a/b', 'new/dir', 'x.md'] })), null);
});

test('pin rule: a changed commit, repo, branch, licence or any other field is refused', () => {
  for (const over of [{ commit: 'd'.repeat(40) }, { repo: 'Evil/x' }, { branch: 'dev' }, { licence: 'MIT' }, { licenceUrl: 'https://x/' }, { notes: 'changed' }, { extra: 1 }, { attribution: { credit: 'y' } }]) {
    assert.match(check(mod('docs-aaaa.json'), repoPin(), repoPin({ ...over, pathScope: ['a/b', 'c', 'd'] })), /other than pathScope/, JSON.stringify(over));
  }
});

test('pin rule: a changed commit hidden next to a legal path addition is refused', () => {
  assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ commit: 'd'.repeat(40), pathScope: ['a/b', 'c', 'ok/path'] })));
});

test('pin rule: a removed or replaced path is refused', () => {
  assert.match(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: ['c'] })), /removed or changed/);
  assert.match(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: ['a/b', 'z'] })), /removed or changed/);
  assert.match(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: ['a/b', 'c', 'c'] })), /repeated/);
});

test('pin rule: hostile added paths are refused', () => {
  for (const p of ['../x', 'a/../../x', 'a/./b', '/abs', 'a//b', 'a/', '', '.', '..', 'a\\b', 'a b', 'a\nb', '%2e%2e/x', 'a/b?x', '~/x', 'C:/x', 'x'.repeat(301), 5, null, { p: 1 }, ['a']]) {
    assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: ['a/b', 'c', p] })), JSON.stringify(p));
  }
});

test('pin rule: a path scope that is not a list is refused', () => {
  assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: 'a/b' })));
  assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pathScope: undefined })));
  assert.ok(check(mod('docs-aaaa.json'), repoPin({ pathScope: [] }), repoPin({ pathScope: ['x'] })));
});

test('pin rule: a new repo pin disguised as an edit or as a new file is refused', () => {
  assert.match(check({ filename: DIR + 'new-1111.json', status: 'added' }, null, repoPin({ id: 'new-1111' })), /new repo pin/);
  assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ id: 'other', pathScope: ['a/b', 'c'] })));
  assert.ok(check(mod('docs-aaaa.json'), repoPin(), repoPin({ pinKind: 'live-capture' })));
  assert.ok(check({ filename: DIR + 'docs-aaaa.json', status: 'added' }, JSON.stringify(repoPin()), repoPin()), 'an existing pin shown as new');
});

// Decision 0015: a plain new snapshot pin of a listed repo that already has pins.
const BC = (n) => String(n).repeat(40);
const snapPin = (n, over = {}) => ({
  schema: 'source-pin/1', type: 'source-pin', id: `base-${BC(n).slice(0, 8)}`, repo: 'Org/base', branch: 'main', commit: BC(n),
  retrieved: '2026-12-14', status: 'live', lastSeenLive: '2026-12-14', pathScope: ['a', 'b'], licence: 'CC-BY-4.0', licenceCheck: 'read',
  licenceUrl: `https://github.com/Org/base/blob/${BC(n)}/LICENSE`, attribution: { credit: 'c', sourceUrl: 'https://github.com/Org/base' }, storage: 's', notes: 'n', ...over,
});
const addedName = (n) => ({ filename: DIR + `base-${BC(n).slice(0, 8)}.json`, status: 'added' });
const auto = (head, over = {}, pins = [snapPin(1)]) => pinProblem(DIR, addedName(head.commit[0]), null, JSON.stringify(head), { autoRepos: ['org/base'], pins, commitProblem: null, ...over });

test('pin rule: a plain new snapshot of a listed repo is allowed, and fails closed without the list or the commit check', () => {
  assert.equal(auto(snapPin(2)), null);
  assert.equal(auto(snapPin(2, { notes: 'different text', storage: 'other', retrieved: '2026-12-15' })), null);
  assert.match(pinProblem(DIR, addedName(2), null, JSON.stringify(snapPin(2))), /needs the owner/);
  assert.match(auto(snapPin(2), { autoRepos: [] }), /needs the owner/);
  assert.match(auto(snapPin(2), { autoRepos: ['Org/other'] }), /needs the owner/);
  assert.match(auto(snapPin(2), { commitProblem: 'the commit is older' }), /older/);
  assert.match(auto(snapPin(2), { commitProblem: undefined }), /not checked/);
  assert.match(auto(snapPin(2), { pins: [] }), /no existing pin/);
  assert.match(auto(snapPin(2), { pins: [snapPin(1, { repo: 'Org/else' })] }), /no existing pin/);
});

test('pin rule: a snapshot that widens or narrows pathScope, or changes any fixed field, is refused', () => {
  assert.match(auto(snapPin(2, { pathScope: ['a', 'b', 'c'] })), /pathScope differs/);
  assert.match(auto(snapPin(2, { pathScope: ['a'] })), /pathScope differs/);
  assert.match(auto(snapPin(2, { pathScope: ['a', 'b', 'b'] })), /repeated/);
  assert.match(auto(snapPin(2, { pathScope: ['a', '../b'] })), /plain relative/);
  assert.match(auto(snapPin(2, { pathScope: ['a', 'b'] }), {}, [snapPin(1, { pathScope: ['a', 'b', 'z'] })]), /pathScope differs/);
  assert.equal(auto(snapPin(2, { pathScope: ['a', 'b', 'z'] }), {}, [snapPin(1), snapPin(3, { pathScope: ['a', 'b', 'z'] })]), null, 'equals the union of all existing pins');
  for (const over of [{ licence: 'MIT' }, { licenceCheck: 'assumption' }, { branch: 'dev' }, { attribution: { credit: 'x' } }, { status: 'gone' }, { extra: 1 }, { licenceUrl: 'https://evil.invalid/LICENSE' }, { pinKind: 'repo' }, { repo: 'Org/base2' }]) {
    assert.ok(auto(snapPin(2, over)), JSON.stringify(over));
  }
});

test('pin rule: a snapshot with a bad id, commit or date is refused', () => {
  const ctx = { autoRepos: ['org/base'], pins: [snapPin(1)], commitProblem: null };
  assert.match(pinProblem(DIR, { filename: DIR + 'base-12345678.json', status: 'added' }, null, JSON.stringify({ ...snapPin(2), id: 'base-12345678' }), ctx), /pin id is not/);
  assert.match(pinProblem(DIR, { filename: DIR + 'base-22222222.json', status: 'added' }, null, JSON.stringify({ ...snapPin(2), commit: 'XYZ' }), ctx), /commit is not 40 hex/);
  assert.ok(auto(snapPin(2, { retrieved: 'yesterday' })));
  assert.ok(auto(snapPin(2, { notes: 'x'.repeat(6001) })));
  assert.ok(auto(snapPin(2, { notes: 5 })));
});

test('pin rule: a modified or live-capture pin ignores the snapshot context', () => {
  assert.match(pinProblem(DIR, { filename: DIR + 'base-11111111.json', status: 'modified' }, JSON.stringify(snapPin(1)), JSON.stringify(snapPin(1, { commit: BC(2) })), { autoRepos: ['org/base'], pins: [snapPin(1)], commitProblem: null }), /other than pathScope/);
});

test('pin rule: a deleted, renamed, copied or oddly named pin is refused', () => {
  assert.match(pinProblem(DIR, { filename: DIR + 'docs-aaaa.json', status: 'removed' }, JSON.stringify(repoPin()), null), /deleted/);
  assert.match(pinProblem(DIR, { filename: DIR + 'b.json', previous_filename: DIR + 'docs-aaaa.json', status: 'renamed' }, null, JSON.stringify(repoPin({ id: 'b' }))), /renamed/);
  assert.match(pinProblem(DIR, { filename: DIR + 'docs-aaaa.json', previous_filename: 'elsewhere/x.json', status: 'renamed' }, JSON.stringify(repoPin()), JSON.stringify(repoPin())), /renamed/);
  assert.ok(pinProblem(DIR, { filename: DIR + 'docs-aaaa.json', status: 'copied' }, JSON.stringify(repoPin()), JSON.stringify(repoPin())));
  for (const name of ['sub/x.json', '../x.json', 'x.JSON', 'x.json.bak', '.json', 'x y.json', 'x.txt']) {
    assert.ok(pinProblem(DIR, { filename: DIR + name, status: 'modified' }, JSON.stringify(repoPin()), JSON.stringify(repoPin())), name);
  }
  assert.ok(pinProblem(DIR, { filename: 'Content/KB/Pins/docs-aaaa.json', status: 'modified' }, JSON.stringify(repoPin()), JSON.stringify(repoPin())), 'other letter case');
});

test('pin rule: unreadable, non-object or invalid JSON is refused', () => {
  for (const bad of ['', 'not json', '[]', 'null', '"x"', '{"a":', undefined]) {
    assert.ok(pinProblem(DIR, mod('docs-aaaa.json'), JSON.stringify(repoPin()), bad), String(bad));
    assert.ok(pinProblem(DIR, mod('docs-aaaa.json'), bad, JSON.stringify(repoPin())), String(bad));
  }
});

test('pin rule: a new or edited live-capture pin is allowed, a bent one is not', () => {
  assert.equal(check({ filename: DIR + 'live-1.json', status: 'added' }, null, livePin()), null);
  assert.equal(check(mod('live-1.json'), livePin(), livePin({ pages: [{ url: 'https://learn.microsoft.com/intune/a' }, { url: 'https://learn.microsoft.com/entra/b?view=x'.replace('?view=x', '') }] })), null);
  const bent = [
    { repo: 'Evil/x' }, { commit: COMMIT }, { branch: 'main' }, { licence: 'MIT' }, { licenceCheck: 'read' }, { sha256: 'xyz' }, { pathScope: ['a', 'b'] },
    { pathScope: ['../x'] }, { pathScope: ['d/x.md'] }, { pages: [] }, { pages: [{ url: 'http://learn.microsoft.com/a' }] },
    { pages: [{ url: 'https://learn.microsoft.com.evil.example/a' }] }, { pages: [{ url: 'https://learn.microsoft.com@evil.example/a' }] },
    { pages: [{ url: 'https://evil.example/a' }] }, { pages: [{ url: 'https://learn.microsoft.com/a/../b' }] },
    { pages: [{ url: 'https://learn.microsoft.com/a', publisher: 'blog' }] }, { pages: [{ url: 'https://learn.microsoft.com/a', x: 1 }] },
    { attribution: { credit: 'x', sourceUrl: 'https://evil.example/' } }, { pinKind: 'repo-commit' },
  ];
  for (const over of bent) assert.ok(check({ filename: DIR + 'live-1.json', status: 'added' }, null, livePin(over)), JSON.stringify(over));
  assert.ok(check(mod('live-1.json'), livePin(), livePin({ id: 'live-2' })), 'id change');
});

test('end to end: a path-only pin PR with a good review is merged by the bot', async () => {
  const f = DIR + 'docs-aaaa.json';
  const s = await exec(scenario({
    files: [{ filename: f, status: 'modified' }, { filename: 'content/kb/records/r1.json', status: 'added' }],
    contents: { [`main:${f}`]: JSON.stringify(repoPin()), [`${SHA}:${f}`]: JSON.stringify(repoPin({ pathScope: ['a/b', 'c', 'd'] })) },
    env: { MB_PIN_DIR: DIR },
  }));
  assert.equal(s.merged.length, 1);
});

test('end to end: a pin PR with a changed commit, an unreadable file or no pin rule input is not handled by the bot as path only', async () => {
  const f = DIR + 'docs-aaaa.json';
  const files = [{ filename: f, status: 'modified' }];
  const bentHead = JSON.stringify(repoPin({ commit: 'd'.repeat(40) }));
  let s = await exec(scenario({ files, contents: { [`main:${f}`]: JSON.stringify(repoPin()), [`${SHA}:${f}`]: bentHead }, env: { MB_PIN_DIR: DIR } }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /pin file .*docs-aaaa\.json/);
  s = await exec(scenario({ files, contents: { [`main:${f}`]: new Error('boom'), [`${SHA}:${f}`]: JSON.stringify(repoPin()) }, env: { MB_PIN_DIR: DIR } }));
  assert.equal(s.merged.length, 0, 'a read error fails closed');
  s = await exec(scenario({ files, contents: { [`${SHA}:${f}`]: JSON.stringify(repoPin()) }, env: { MB_PIN_DIR: DIR } }));
  assert.equal(s.merged.length, 0, 'a missing old file for an edit fails closed');
  s = await exec(scenario({ files: [{ filename: 'Content/KB/Pins/x.json', status: 'added' }], env: { MB_PIN_DIR: DIR } }));
  assert.equal(s.merged.length, 0, 'other letter case is still a pin change');
});

test('end to end (decision 0015): a new snapshot pin of a listed repo is merged only when the commit checks pass', async () => {
  const old = snapPin(1);
  const fresh = snapPin(2);
  const f = DIR + `base-${BC(2).slice(0, 8)}.json`;
  const oldFile = DIR + `base-${BC(1).slice(0, 8)}.json`;
  const base = () => ({
    files: [{ filename: f, status: 'added' }, { filename: 'NOTICE', status: 'modified' }],
    contents: {
      'main:content/kb/pins': [{ type: 'file', name: oldFile.slice(DIR.length), path: oldFile }],
      [`main:${oldFile}`]: JSON.stringify(old),
      [`${SHA}:${f}`]: JSON.stringify(fresh),
    },
    compare: { [`${BC(2)}...main`]: 'ahead', [`${BC(1)}...${BC(2)}`]: 'ahead' },
    env: { MB_PIN_DIR: DIR, MB_AUTO_PIN_REPOS: 'Org/base' },
  });
  let s = await exec(scenario(base()));
  assert.equal(s.merged.length, 1, s.posted.join(' | '));
  // no list: owner
  let o = base(); o.env = { MB_PIN_DIR: DIR };
  s = await exec(scenario(o));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /needs the owner/);
  // a commit that is not on the branch, older than an existing pin, or unreadable
  o = base(); o.compare = { [`${BC(2)}...main`]: 'behind', [`${BC(1)}...${BC(2)}`]: 'ahead' };
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0); assert.match(s.posted[0], /not on the main branch/);
  o = base(); o.compare = { [`${BC(2)}...main`]: 'ahead', [`${BC(1)}...${BC(2)}`]: 'behind' };
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0); assert.match(s.posted[0], /older than the existing pin/);
  o = base(); o.compare = { [`${BC(2)}...main`]: 'diverged', [`${BC(1)}...${BC(2)}`]: 'ahead' };
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0);
  o = base(); o.compare = {};
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0); assert.match(s.posted[0], /could not be checked/);
  // a folder listing that cannot be read
  o = base(); delete o.contents['main:content/kb/pins'];
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0);
  // widened pathScope next to a good commit
  o = base(); o.contents[`${SHA}:${f}`] = JSON.stringify(snapPin(2, { pathScope: ['a', 'b', 'new'] }));
  s = await exec(scenario(o)); assert.equal(s.merged.length, 0); assert.match(s.posted[0], /pathScope differs/);
});

test('end to end (decision 0015): many existing pins are read, only the 10 newest are compared, over 300 is refused', async () => {
  const hex = (i) => i.toString(16).padStart(8, '0').repeat(5); // a different first 8 characters for every pin
  const mk = (i) => snapPin(1, { id: `base-${hex(i).slice(0, 8)}`, commit: hex(i), licenceUrl: `https://github.com/Org/base/blob/${hex(i)}/LICENSE` });
  const build = (count) => {
    const pins = Array.from({ length: count }, (_, i) => mk(i + 1));
    const contents = { 'main:content/kb/pins': pins.map((p) => ({ type: 'file', name: `${p.id}.json`, path: `${DIR}${p.id}.json` })) };
    pins.forEach((p) => { contents[`main:${DIR}${p.id}.json`] = JSON.stringify(p); });
    const fresh = snapPin(2);
    const f = DIR + `${fresh.id}.json`;
    contents[`${SHA}:${f}`] = JSON.stringify(fresh);
    const compare = { [`${BC(2)}...main`]: 'ahead' };
    pins.slice(0, 10).forEach((p) => { compare[`${p.commit}...${BC(2)}`] = 'ahead'; }); // the others are not in the map: a call would throw
    return scenario({ files: [{ filename: f, status: 'added' }], contents, compare, env: { MB_PIN_DIR: DIR, MB_AUTO_PIN_REPOS: 'Org/base' } });
  };
  let s = await exec(build(60));
  assert.equal(s.merged.length, 1, s.posted.join(' | '));
  s = await exec(build(301));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /more than 300/);
});

test('end to end: a rename out of the pin folder is refused', async () => {
  const s = await exec(scenario({ files: [{ filename: 'docs/x.json', previous_filename: DIR + 'docs-aaaa.json', status: 'renamed' }], env: { MB_PIN_DIR: DIR } }));
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /renamed/);
});

test('end to end: without pin-dir set, the bot behaves as before', async () => {
  const s = await exec(scenario({ files: [{ filename: DIR + 'docs-aaaa.json', status: 'modified' }] }));
  assert.equal(s.merged.length, 1);
});

// Decision 0014: batch merging of record-only PRs.
const GREEN_AT_C = { id: 4, status: 'completed', conclusion: 'success', head_sha: 'c'.repeat(40) };
const RUNNING = { id: 6, status: 'in_progress', conclusion: null, head_sha: 'd'.repeat(40) };
const BATCH_ENV = { MB_FREEZE_RED: 'true', MB_BATCH_PATHS: 'content/kb/knowledge/\ncontent/kb/pins/' };
const RECORD_FILES = [{ filename: 'content/kb/knowledge/a.json' }];
function threePrs(over = {}) {
  const s = scenario({ files: RECORD_FILES, mainRuns: [RUNNING, GREEN_AT_C], env: BATCH_ENV, ...over });
  s.prs = [s.pr, { ...s.pr, number: 8 }, { ...s.pr, number: 9 }];
  return s;
}

test('batch: record-only PRs merge back to back while a main run is going, and one main run starts after the batch', async () => {
  const s = threePrs();
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7, 8, 9]);
  assert.equal(s.dispatched.length, 1, 'one main run for the whole batch, not one per merge');
  assert.match(s.posted[0], /once after this run's merges/);
});

test('batch: with no main run going the batch still starts only one main run', async () => {
  const s = threePrs({ mainRuns: [GREEN_AT_C] });
  await exec(s);
  assert.equal(s.merged.length, 3);
  assert.equal(s.dispatched.length, 1);
});

test('batch: at the limit of uncovered merges a record-only PR waits', async () => {
  const s = threePrs({ uncovered: 5 });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.equal(s.dispatched.length, 0);
  assert.match(s.posted[0], /limit 5, the batch limit/);
});

test('batch: one below the limit merges one PR, and the next one hits the limit', async () => {
  const s = threePrs({ uncovered: 4 });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7]);
});

test('batch: the limit is counted across merges in one run', async () => {
  const s = threePrs({ uncovered: 3 });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7, 8], 'two merges bring the count to the limit of 5');
});

test('batch: at the limit with no main run going, the bot starts one, waits for it, then starts its own next run', async () => {
  const s = threePrs({ uncovered: 5, mainRuns: [GREEN_AT_C] });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.equal(s.dispatched.length, 1, 'a main run is started so the limit cannot stick');
  assert.equal(s.selfDispatched.length, 1, 'the run that finished green wakes the waiting PRs through a new bot run');
});

test('batch: at the limit with a main run going, the bot starts none of its own and waits for the one going', async () => {
  const s = threePrs({ uncovered: 5 });
  await exec(s);
  assert.equal(s.dispatched.length, 0);
  assert.equal(s.selfDispatched.length, 1, 'the run is still going at the limit of the wait, so look again');
});

test('batch: a cancelled main run at the limit does not start a loop of bot runs', async () => {
  const s = threePrs({ uncovered: 5, mainRuns: [GREEN_AT_C], newRunConclusion: 'cancelled' });
  await exec(s);
  assert.equal(s.dispatched.length, 1);
  assert.equal(s.selfDispatched.length, 0);
});

test('batch: a red main run at the limit stops the run, and a red main starts no new main run', async () => {
  const red = threePrs({ uncovered: 5, mainRuns: [GREEN_AT_C], newRunConclusion: 'failure' });
  await exec(red);
  assert.equal(red.selfDispatched.length, 0);
  const alreadyRed = threePrs({ uncovered: 5, mainRuns: [{ id: 5, status: 'completed', conclusion: 'failure', head_sha: 'e'.repeat(40) }, GREEN_AT_C] });
  await exec(alreadyRed);
  assert.equal(alreadyRed.dispatched.length, 0);
  assert.equal(alreadyRed.selfDispatched.length, 0);
});

test('batch: a batch and a PR waiting on the limit start one main run, and the bot waits for it', async () => {
  const s = threePrs({ uncovered: 3, mainRuns: [GREEN_AT_C] });
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7, 8]);
  assert.equal(s.dispatched.length, 1, 'one main run for the batch');
  assert.equal(s.selfDispatched.length, 1);
});

test('batch: a PR that waits only for the owner never makes the bot wait or start a main run', async () => {
  const s = threePrs({ uncovered: 5, mainRuns: [GREEN_AT_C], files: [{ filename: '.github/workflows/x.yml' }] });
  await exec(s);
  assert.equal(s.dispatched.length, 0);
  assert.equal(s.selfDispatched.length, 0);
});

test('batch: a PR that is not record-only waits while any merge is uncovered, and merges when none is', async () => {
  const waits = threePrs({ uncovered: 1, mainRuns: [GREEN_AT_C], files: [{ filename: 'docs/foo.md' }] });
  await exec(waits);
  assert.equal(waits.merged.length, 0);
  assert.match(waits.posted[0], /not record-only/);
  const goes = threePrs({ uncovered: 0, mainRuns: [GREEN_AT_C], files: [{ filename: 'docs/foo.md' }] });
  goes.prs = [goes.pr];
  await exec(goes);
  assert.equal(goes.merged.length, 1);
});

test('batch: the fixes-main label skips the limit as it skips the freeze', async () => {
  const s = threePrs({ uncovered: 9, mainRuns: [GREEN_AT_C] });
  s.prs = [{ ...s.pr, labels: [{ name: 'ready-to-merge' }, { name: 'fixes-main' }] }];
  await exec(s);
  assert.equal(s.merged.length, 1);
});

test('batch: the limit comes from batch-max, and a bad value means 1', async () => {
  const two = threePrs({ uncovered: 2, env: { ...BATCH_ENV, MB_BATCH_MAX: '2' } });
  await exec(two);
  assert.equal(two.merged.length, 0);
  for (const bad of ['0', 'abc', '2.5', '99', '-1']) {
    const s = threePrs({ uncovered: 1, env: { ...BATCH_ENV, MB_BATCH_MAX: bad } });
    await exec(s);
    assert.equal(s.merged.length, 0, `batch-max ${bad} is treated as 1`);
  }
});

test('batch: no green main run to count from means wait (fail closed)', async () => {
  const s = threePrs({ mainRuns: [RUNNING] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: a green run without a head sha cannot be counted from, so wait', async () => {
  const s = threePrs({ mainRuns: [RUNNING, { id: 4, status: 'completed', conclusion: 'success' }] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: an unreadable count means wait', async () => {
  const s = threePrs({ uncoveredFails: 'boom' });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: a red latest finished main run still freezes record-only PRs', async () => {
  const s = threePrs({ mainRuns: [RUNNING, { id: 5, status: 'completed', conclusion: 'failure', head_sha: 'e'.repeat(40) }, GREEN_AT_C] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: red main alone freezes record-only PRs when no run is going', async () => {
  const s = threePrs({ mainRuns: [{ id: 5, status: 'completed', conclusion: 'failure', head_sha: 'e'.repeat(40) }, GREEN_AT_C] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: the fixes-main label still lets a PR through red main', async () => {
  const s = threePrs({ mainRuns: [{ id: 5, status: 'completed', conclusion: 'failure', head_sha: 'e'.repeat(40) }, GREEN_AT_C] });
  s.prs = [{ ...s.pr, labels: [{ name: 'ready-to-merge' }, { name: 'fixes-main' }] }];
  await exec(s);
  assert.equal(s.merged.length, 1);
});

test('batch: a PR that also changes a file outside batch-paths keeps the old wait', async () => {
  const s = threePrs({ files: [...RECORD_FILES, { filename: 'scripts/tool.mjs' }] });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /still going/);
});

test('batch: a path that only starts with a batch folder name is not under it', async () => {
  const s = threePrs({ files: [{ filename: 'content/kb/knowledge-extra/a.json' }] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});

test('batch: without batch-paths nothing changes and a going main run still waits', async () => {
  const s = threePrs({ env: { MB_FREEZE_RED: 'true' } });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.match(s.posted[0], /still going/);
});

test('batch: without the freeze the batch settings do nothing and each merge is as before', async () => {
  const s = threePrs({ env: { MB_BATCH_PATHS: 'content/kb/knowledge/' } });
  await exec(s);
  assert.equal(s.merged.length, 3);
  assert.equal(s.dispatched.length, 3, 'one main run per merge, the old way');
});

test('batch: a non-record PR never lands on top of uncovered batch merges, it waits for the batch main run', async () => {
  const s = threePrs({ mainRuns: [GREEN_AT_C] });
  s.filesByPr = { 8: [{ filename: 'docs/foo.md' }] };
  await exec(s);
  assert.deepEqual(s.merged.map((m) => m.pull_number), [7, 9], 'PR 8 is not record-only and waits');
  assert.equal(s.dispatched.length, 1, 'one main run for the batch');
  assert.equal(s.selfDispatched.length, 1, 'PR 8 waits on that run, so the bot looks again after it');
  assert.match(s.posted.find((b) => /not record-only/.test(b)), /limit 1/);
});

test('batch: a main run that cannot be started leaves the merges in place and logs it', async () => {
  const s = threePrs({ dispatchRefused: 'nope' });
  await exec(s);
  assert.equal(s.merged.length, 3);
  assert.equal(s.dispatched.length, 0);
});

test('batch: a dry run merges nothing and starts nothing', async () => {
  const s = threePrs({ env: { ...BATCH_ENV, MB_DRY_RUN: 'true' } });
  await exec(s);
  assert.equal(s.merged.length, 0);
  assert.equal(s.dispatched.length, 0);
});

test('batch: the PR own checks still gate a record-only PR', async () => {
  const s = threePrs({ checks: [{ id: 1, name: 'preflight / preflight', status: 'completed', conclusion: 'failure' }] });
  await exec(s);
  assert.equal(s.merged.length, 0);
});
