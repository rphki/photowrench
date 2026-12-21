import test from 'node:test';
import { selection, reportRuns } from './platform-checks.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stem = 'PW-0001-example';
const branch = 'feature/' + stem;
const spec = 'change-specs/' + stem + '.md';
const proposal = '# PW-0001: Example\n\n- **Status:** Implemented\n\n## Summary\nA test.\n\n## Motivation\nTest.\n';
const jobs = ['frontend', 'rust (ubuntu-latest)', 'rust (macos-latest)', 'rust (windows-latest)', 'build'];

// Use a file-only Git transport and a fake GitHub CLI. Never inherit a hook's
// index, repository or working directory when pre-push runs these tests.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pw task '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'checkout');
  mkdirSync(cwd);
  const env = {
    PATH: dir + ':' + process.env.PATH, HOME: dir, GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file', CLAUDE_PROJECT_DIR: cwd, npm_config_offline: 'true',
  };
  const write = (file, content) => writeFileSync(join(cwd, file), content);
  const run = (bin, argv, input = '', fail = false, extra = {}) => {
    const r = spawnSync(bin, argv, { cwd, env: { ...env, ...extra }, encoding: 'utf8', input });
    assert.equal(r.status === 0, !fail, [bin, ...argv, r.stdout, r.stderr, r.error].join(' '));
    return (fail ? r.stdout + r.stderr : r.stdout).trim();
  };
  const git = (...args) => run('git', args);
  const npm = (cmd, ...args) => run('npm', ['run', '--silent', 'task:' + cmd, '--', ...args]);
  const head = () => git('rev-parse', 'HEAD');
  const submit = (paths, fail = false, extra = {}) =>
    run('node', ['scripts/task.mjs', 'submit', head(), 'fixture', ...paths], '', fail, extra);
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.org');
  git('config', 'user.name', 'Test');
  git('init', '--bare', '-q', '../remote');
  const url = 'https://github.com/example/test.git';
  git('config', 'url.' + join(dir, 'remote') + '.insteadOf', url);
  git('remote', 'add', 'origin', url);
  mkdirSync(join(cwd, 'change-specs'));
  mkdirSync(join(cwd, 'scripts'));
  write('change-specs/README.md', 'Guide');
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  write('package.json', JSON.stringify({ scripts: { ...scripts, 'check:all': 'test -z "$FAIL_CHECK"' } }));
  for (const file of ['scripts/task.mjs', 'scripts/task-hook.mjs', 'scripts/platform-checks.mjs']) copyFileSync(file, join(cwd, file));
  git('add', 'change-specs', 'scripts', 'package.json');
  git('commit', '-qm', 'initial');
  git('push', '-q', 'origin', 'main');
  write('../gh', `#!/usr/bin/env node
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
if (process.env.NO_AUTH) process.exit(1);
const name = args[args.indexOf('--head') + 1];
const file = '.git/mock-pr';
if (args[0] === 'workflow') {
  if (args[1] !== 'run' || args[2] !== 'ci.yml') process.exit(3);
  const input = Object.fromEntries(args.filter(x => x.includes('=')).map(x => x.split('=')));
  const run = { workflowName: 'Platform Checks', event: 'workflow_dispatch', databaseId: 42,
    headBranch: args[args.indexOf('--ref') + 1], headSha: process.env.STALE || input.expected_sha,
    displayTitle: 'Platform Checks · ' + input.request, status: 'completed', conclusion: 'success',
    url: 'https://example.test/actions/runs/42' };
  fs.writeFileSync('.git/mock-run', JSON.stringify(run));
  console.log(run.url);
} else if (args[0] === 'run') {
  const run = fs.existsSync('.git/mock-run') && JSON.parse(fs.readFileSync('.git/mock-run'));
  console.log(JSON.stringify(args[1] === 'view' ? run : run ? [run] : []));
} else if (args[1] === 'create') {
  if (fs.existsSync(file)) process.exit(2);
  fs.writeFileSync(file, JSON.stringify({
    number: 7, state: 'OPEN', url: 'https://example.test/7', headRefName: name,
    headRefOid: execFileSync('git', ['rev-parse','HEAD'], {encoding:'utf8'}).trim(),
    baseRefName: 'main', statusCheckRollup: [{ name: 'frontend', status: 'QUEUED' }]
  }));
  if (process.env.INTERRUPT) process.exit(1);
} else {
  const pr = fs.existsSync(file) && JSON.parse(fs.readFileSync(file));
  if (pr && process.env.SYNC_PR) {
    pr.headRefOid = execFileSync('git', ['ls-remote','origin','refs/heads/' + name], {encoding:'utf8'}).split('\\t')[0];
    fs.writeFileSync(file, JSON.stringify(pr));
  }
  console.log(JSON.stringify(pr && name === pr.headRefName ? [pr] : []));
}`);
  chmodSync(join(dir, 'gh'), 0o755);
  const update = fields => {
    const pr = JSON.parse(readFileSync(join(cwd, '.git/mock-pr')));
    write('.git/mock-pr', JSON.stringify({ ...pr, ...fields }));
  };
  const start = () => {
    write(spec, proposal);
    npm('start', stem);
    assert.equal(git('branch', '--show-current'), branch);
    git('add', spec);
  };
  return { git, npm, start, submit, update, run, write, head };
}

test('reviewed selection, failed checks, interrupted creation, retry and stale PR', t => {
  const { git, start, npm, submit, head, update, write } = fixture(t);
  write('unrelated', 'staged');
  git('add', 'unrelated');
  write('unrelated', 'local');
  start();
  const base = head();
  write(spec, proposal + 'other edits');
  assert.match(submit([spec], true), /overlap/);
  write(spec, proposal);
  submit([spec], true, { NO_AUTH: '1' });
  submit([spec], true, { FAIL_CHECK: '1' });
  assert.equal(head(), base);
  submit([spec], true, { INTERRUPT: '1' });
  const commit = head();
  assert.notEqual(commit, base);
  assert.match(npm('submit', commit, 'fixture'), /Verified https:/);
  assert.equal(head(), commit);
  assert.equal(git('show', ':unrelated'), 'staged');
  assert.equal(git('status', '--porcelain'), 'AM unrelated');
  assert.equal(git('diff', '--name-only', 'origin/main...HEAD'), spec);
  assert.match(npm('check'), /QUEUED/);
  update({ statusCheckRollup: jobs.map(name => ({ name, conclusion: 'SUCCESS' })) });
  assert.match(npm('check', '--watch'), /SUCCESS/);
  update({ headRefOid: base });
  assert.match(submit([], true), /disagree/);
  update({ state: 'CLOSED' });
  assert.match(submit([], true), /closed/);
});

for (const mode of ['merged', 'squash', 'dirty', 'advanced', 'open', 'unknown']) {
  test('previous branch: ' + mode, t => {
    const { git, start, npm, submit, head, update, write } = fixture(t);
    start();
    submit([spec]);
    git('switch', 'main');
    if (mode === 'squash') {
      git('merge', '--squash', branch);
      git('commit', '-qm', 'squashed');
    } else if (mode !== 'open') git('merge', '--ff-only', branch);
    git('push', 'origin', 'main');
    update({
      state: mode === 'open' ? 'OPEN' : 'MERGED', mergeCommit: { oid: head() },
      statusCheckRollup: [{ name: 'frontend', conclusion: 'FAILURE' }],
    });
    git('push', 'origin', '--delete', branch);
    if (mode === 'dirty') write('keep', 'untouched');
    if (mode === 'advanced') {
      git('switch', branch);
      git('commit', '--allow-empty', '-qm', 'unpublished');
    }
    if (mode === 'unknown') write('.git/photowrench-tasks.json', '{}');
    const result = npm('start', 'FIX-0001-example');
    if (mode !== 'unknown') assert.match(result, /frontend FAILURE/);
    assert.equal(git('branch', '--show-current'), 'fix/FIX-0001-example');
    assert.equal(Boolean(git('branch', '--list', branch)), !['merged', 'squash'].includes(mode));
  });
}

for (const client of ['codex', 'claude', 'cursor']) {
  test(client + ' config: scope, single reminder, pause and local mode', t => {
    const { run, npm, start } = fixture(t);
    const file = '.' + client + (client === 'claude' ? '/settings.json' : '/hooks.json');
    const { hooks } = JSON.parse(readFileSync(file));
    const cursor = client === 'cursor';
    function invoke(prompt, id = 'one') {
      const evt = cursor ? (prompt ? 'beforeSubmitPrompt' : 'stop') : (prompt ? 'UserPromptSubmit' : 'Stop');
      const entry = hooks[evt].at(-1);
      const cmd = cursor ? entry.command : entry.hooks[0].command;
      const input = JSON.stringify({ session_id: id, conversation_id: id, status: 'completed' });
      return JSON.parse(run('sh', ['-c', cmd], input));
    }
    invoke(true);
    assert.deepEqual(invoke(false), {});
    start();
    assert.deepEqual(invoke(false, 'other'), {});
    const response = invoke(false);
    if (cursor) assert.ok(response.followup_message);
    else assert.equal(response.decision, 'block');
    assert.deepEqual(invoke(false), {});
    invoke(true);
    npm('start', stem);
    invoke(true);
    assert.deepEqual(invoke(false), {});
    npm('start', stem, '--local');
    assert.deepEqual(invoke(false), {});
  });
}

test('handoff across clients, rejected push, recovery and update of the same PR', t => {
  const { git, start, npm, submit, head, write, run } = fixture(t);
  const event = (client, phase) => JSON.parse(run('node', ['scripts/task-hook.mjs', client, phase],
    JSON.stringify({ session_id: client, conversation_id: client, status: 'completed' })));
  event('codex', 'prompt');
  start();
  event('claude', 'prompt');
  assert.deepEqual(event('claude', 'stop'), {});
  npm('start', stem);
  git('config', 'remote.origin.pushurl', '../missing-remote');
  assert.match(submit([spec], true), /git --literal-pathspecs push/);
  const commit = head();
  assert.deepEqual(event('claude', 'stop'), {});
  git('config', '--unset', 'remote.origin.pushurl');
  assert.match(submit([]), /Verified/);
  assert.equal(head(), commit);
  event('cursor', 'prompt');
  npm('start', stem);
  write('follow-up', 'reviewed');
  git('add', 'follow-up');
  assert.match(submit(['follow-up'], false, { SYNC_PR: '1' }), /Verified https:\/\/example.test\/7/);
  assert.deepEqual(event('cursor', 'stop'), {});
  assert.equal(git('rev-list', '--count', 'origin/main..HEAD'), '2');
});

test('local-only mode works offline and cannot submit, duplicate IDs are rejected', t => {
  const { git, npm, run, submit, write } = fixture(t);
  write(spec, proposal);
  run('node', ['scripts/task.mjs', 'start', stem, '--local'], '', false, { NO_AUTH: '1' });
  assert.match(npm('check'), /Local only/);
  assert.match(run('node', ['scripts/task.mjs', 'verify', 'all'], '', true, { NO_AUTH: '1' }), /Local only/);
  git('add', spec);
  assert.match(submit([spec], true), /submission mode/);
  assert.match(run('node', ['scripts/task.mjs', 'start', 'PW-0001-other'], '', true), /already used/);
});

test('manual selections preserve explicit choices and require evidence to omit the host', () => {
  const proof = ['--verified-local', 'a'.repeat(40)];
  assert.deepEqual(selection(['others'], 'darwin').targets, ['linux', 'macos', 'windows']);
  assert.deepEqual(selection(['others', ...proof], 'darwin').targets, ['linux', 'windows']);
  assert.deepEqual(selection(['others', ...proof, 'macos', 'web'], 'darwin').targets,
    ['linux', 'windows', 'macos', 'web']);
  assert.deepEqual(selection(['all']).targets, ['linux', 'macos', 'windows', 'web']);
  assert.throws(() => selection([]));
  assert.throws(() => selection(['unknown']));
});

test('manual dispatch checks the pushed revision, returns a link and watches only that run', t => {
  const { npm, git, head, run } = fixture(t);
  const verify = ['scripts/task.mjs', 'verify'];
  assert.match(npm('check', '--watch'), /No platform checks requested/);
  assert.match(npm('verify', 'windows', 'linux', '--build'), /checks and builds.*\n.*actions\/runs\/42/);
  assert.match(npm('check', '--watch', '--run', '42'), /42 success/);
  assert.match(run('node', [...verify, 'others', '--verified-local', head()], '', true, { CI: 'true' }),
    /clean matching desktop/);
  assert.match(run('node', [...verify, 'all'], '', true, { STALE: 'bad' }), /revision or request differs/);
  assert.match(npm('check', '--watch'), /superseded/);
  git('switch', '-c', 'local');
  git('commit', '--allow-empty', '-qm', 'unpublished');
  assert.match(run('node', [...verify, 'all'], '', true), /Remote branch not found/);
  assert.match(npm('verify', 'web', '--branch', 'main'), /web checks only/);
  git('switch', 'main');
  git('commit', '--allow-empty', '-qm', 'ahead');
  assert.match(run('node', [...verify, 'all'], '', true), /revisions differ/);
});

test('monitoring distinguishes concurrent, pending, failed and cancelled requests', async () => {
  const runs = ['failure', 'cancelled', 'success', ''].map((conclusion, databaseId) => ({
    workflowName: 'Platform Checks', event: 'workflow_dispatch', databaseId, headSha: 'tip',
    headBranch: 'main', status: conclusion ? 'completed' : 'queued', conclusion, url: 'test',
  }));
  const cli = (cmd, op, id) => {
    assert.equal(cmd, 'run');
    return JSON.stringify(op === 'view' ? runs[id] : runs);
  };
  await assert.rejects(reportRuns(cli, 'main', 'tip', true), /Multiple requests/);
  for (const id of ['0', '1']) {
    await assert.rejects(reportRuns(cli, 'main', 'tip', true, id), /Inspect platform/);
  }
  await reportRuns(cli, 'main', 'tip', true, '2');
  await assert.rejects(reportRuns(cli, 'main', 'new', true, '2'), /different revision/);
});

test('ordinary events allocate no runners and the platform planner validates its matrix', () => {
  const read = name => readFileSync('.github/workflows/' + name + '.yml', 'utf8');
  const ci = read('ci');
  for (const text of [ci, read('web')]) {
    assert.doesNotMatch(text, /^  (?:push|pull_request|pull_request_target):/m);
    assert.match(text, /^  workflow_dispatch:/m);
  }
  assert.match(read('release'), /tags:\s*\n\s*- 'v\*'/);
  assert.doesNotMatch(ci, /: write|deploy-pages|upload-pages|tauri-action/);
  const code = ci.split("node <<'JS'")[1].split('\n          JS')[0].split('\n').slice(1).join('\n');
  const plan = opts => spawnSync(process.execPath, ['-e', code], {
    env: { OPTIONS: JSON.stringify(opts), GITHUB_SHA: 'tip' }, encoding: 'utf8',
  });
  assert.equal(plan({ windows: true, linux: true }).stdout.trim(), 'runners=["ubuntu-latest","windows-latest"]');
  assert.equal(plan({ web: true }).stdout.trim(), 'runners=[]');
  assert.equal(plan({ macos: true }).stdout.trim(), 'runners=["macos-latest"]');
  const full = { package: true, build: true, linux: true, macos: true, windows: true, web: true };
  assert.equal(plan(full).stdout.trim(), 'runners=["ubuntu-22.04","macos-latest","windows-latest"]');
  for (const key of ['build', 'linux', 'macos', 'windows', 'web']) {
    assert.notEqual(plan({ ...full, [key]: false }).status, 0);
  }
  assert.notEqual(plan({}).status, 0);
  assert.notEqual(plan({ web: true, expected_sha: 'other' }).status, 0);
});
