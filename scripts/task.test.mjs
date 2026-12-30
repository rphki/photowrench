import test from 'node:test';
import { groups } from './local-checks.mjs';
import { selection, reportRuns } from './platform-checks.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stem = 'PW-0001-example';
const branch = 'feature/' + stem;
const spec = 'change-specs/' + stem + '.md';
const proposal = '---\nstatus: implemented\n---\n\n# PW-0001: Example\n\n## Summary\nA test.\n\n## Motivation\nTest.\n';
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
  mkdirSync(join(cwd, 'src'));
  mkdirSync(join(cwd, 'crates/core'), { recursive: true });
  for (const tool of ['cargo', 'rustc', 'rustfmt', 'rustup']) {
    write('../' + tool, '#!/bin/sh\necho "${TOOL_VERSION:-stable}"\nif [ "$1" = target ] && [ -z "$NO_WASM" ]; then echo wasm32-unknown-unknown; fi\n');
    chmodSync(join(dir, tool), 0o755);
  }
  for (const hook of ['.githooks/pre-commit', '.githooks/pre-push', '.claude/hooks/stop-check.sh']) {
    mkdirSync(join(cwd, hook, '..'), { recursive: true });
    copyFileSync(hook, join(cwd, hook));
    chmodSync(join(cwd, hook), 0o755);
  }
  write('change-specs/README.md', 'Guide');
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  write('package.json', JSON.stringify({ scripts }));
  write('scripts/checks.sh', [
    'echo "$1" >> .git/ran-checks',
    'if [ -n "$MUTATE" ]; then echo "edit" >> src/app.ts; fi',
    'test "$FAIL_CHECK" != "$1"',
  ].join('\n'));
  for (const file of ['scripts/task.mjs', 'scripts/task-hook.mjs', 'scripts/platform-checks.mjs', 'scripts/local-checks.mjs']) copyFileSync(file, join(cwd, file));
  git('add', 'change-specs', 'scripts', 'package.json', '.githooks', '.claude');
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
  const calls = () => run('sh', ['-c', 'if [ -f .git/ran-checks ]; then cat .git/ran-checks; fi'])
    .split('\n').filter(Boolean);
  return { git, npm, start, submit, update, run, write, head, calls };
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
  for (const text of [proposal.replace('implemented', 'accepted'), proposal.replace(/^---[^]*?---\n/, '- **Status:** Accepted\n')]) {
    write(spec, text);
    git('add', spec);
    assert.match(submit([spec], true), /implemented status/);
  }
  write(spec, proposal);
  git('add', spec);
  submit([spec], true, { NO_AUTH: '1' });
  // An unrelated input must not become part of a verified code snapshot.
  write('code', 'new');
  git('add', 'code');
  assert.match(submit([spec, 'code'], true), /differs from the intended/);
  git('restore', '--staged', 'code');
  rmSync(join(git('rev-parse', '--show-toplevel'), 'code'));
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
  const codeql = read('codeql');
  assert.doesNotMatch(codeql, /^  (?:push|pull_request|pull_request_target):/m);
  // Only Dependabot PRs may allocate runners: every job needs the author condition.
  const deps = read('dependencies');
  assert.doesNotMatch(deps, /^  (?:push|pull_request_target):/m);
  const depJobs = deps.split('\njobs:\n')[1].split(/^(?=  [\w-]+:$)/m);
  assert.equal(depJobs.length, 3);
  for (const job of depJobs) {
    assert.match(job, /^    if: .*github\.event\.pull_request\.user\.login == 'dependabot\[bot\]'$/m);
  }
  const action = readFileSync('.github/actions/build-web/action.yml', 'utf8');
  for (const text of [ci, codeql, deps, action, read('release'), read('web')]) {
    for (const [, ref] of text.matchAll(/uses: (?!\.\/)(\S+)/g)) assert.match(ref, /@[a-f0-9]{40}$/);
  }
  // A merge may only start a release, and only with a change to the file that holds the version.
  assert.match(read('release'), /^on:\n  push:\n    branches: \[main\]\n    paths: \[Cargo\.toml\]\n  workflow_dispatch:$/m);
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

test('selection: component defaults and cross-component overrides', () => {
  const full = groups('unknown');
  assert.equal(full.length, 8);
  for (const file of ['.gitignore', 'LICENSE', 'NOTICE', 'docs/notes.md', 'src/README.md']) {
    assert.deepEqual(groups(file), []);
  }
  for (const file of ['.github/workflows/ci.yml',
    'src-tauri/build.rs', 'src/lib/i18n/de.json', '.githooks/pre-commit', 'nested/.gitignore',
    'nested/LICENSE', 'nested/NOTICE',
    'notes.mdx', 'src/service-worker/tsconfig.json']) assert.deepEqual(groups(file), full);
  for (const file of ['Cargo.lock', 'crates/wasm/Cargo.toml', 'deny.toml']) {
    assert.deepEqual(groups(file), [...full, 'cargo-deny']);
  }
  for (const file of ['package.json', 'src/package-lock.json']) assert.deepEqual(groups(file), [...full, 'npm-audit']);
  for (const file of ['notes.md', 'LICENSE']) assert.deepEqual(groups(file, true), [...full, 'cargo-deny', 'npm-audit']);
  const frontend = ['types', 'viewer'], native = ['native-fmt', 'native-lint', 'native-test'];
  const wasm = ['wasm-fmt', 'wasm-lint'];
  assert.deepEqual(groups('src/lib/Viewer.svelte'), frontend);
  assert.deepEqual(groups('static/image.svg'), frontend);
  assert.deepEqual(groups('src-tauri/src/lib.rs'), native);
  assert.deepEqual(groups('crates/core/src/lib.rs'), [...native, ...wasm]);
  assert.deepEqual(groups('crates/wasm/src/lib.rs'), wasm);
  assert.deepEqual(groups('src/lib/wasm/photowrench_wasm.d.ts'), [...frontend, ...wasm]);
});

const changes = ['node', ['scripts/local-checks.mjs', 'review']];
const stop = ['bash', ['.claude/hooks/stop-check.sh']];
const pushHook = ['bash', ['.githooks/pre-push']];
const updateRef = (id, name = 'topic', old = '0'.repeat(40)) =>
  'refs/heads/' + name + ' ' + id + ' refs/heads/' + name + ' ' + old + '\n';

test('local checks: docs and ignore files bypass all checks across real hooks and retry', t => {
  const { git, start, submit, write, calls, run } = fixture(t);
  git('config', 'core.hooksPath', '.githooks');
  start();
  write('.gitignore', 'scratch');
  write('tabs\tand\nspaces ü.md', 'hello');
  run(...stop);
  run(...changes);
  git('add', '.gitignore');
  assert.match(submit([spec, '.gitignore']), /No applicable/);
  submit([]);
  assert.deepEqual(calls(), []);
});

test('local checks: review, commit, push, Stop and retry share successful inputs', t => {
  const { git, start, submit, write, calls, run } = fixture(t);
  git('config', 'core.hooksPath', '.githooks');
  start();
  write('src/app.ts', 'original');
  run(...changes);
  assert.deepEqual(calls(), ['types', 'viewer']);
  git('add', 'src/app.ts');
  assert.match(submit([spec, 'src/app.ts']), /reused types, viewer/);
  run(...stop);
  submit([]);
  assert.deepEqual(calls(), ['types', 'viewer']);
  write('src/app.ts', 'changed');
  run(...stop);
  assert.deepEqual(calls(), ['types', 'viewer', 'types', 'viewer']);
  write('.git/photowrench-checks/types', 'broken');
  run(...changes);
  assert.equal(calls().length, 5);
  assert.equal(calls().at(-1), 'types');
});

test('local checks: partial staging and pushing another revision cannot certify different inputs', t => {
  const { git, write, calls, run, head } = fixture(t);
  git('config', 'core.hooksPath', '.githooks');
  write('src/app.ts', 'first');
  git('add', 'src/app.ts');
  write('src/app.ts', 'second');
  assert.match(run('git', ['commit', '-m', 'partial'], '', true), /differs from the intended/);
  assert.deepEqual(calls(), []);
  git('add', 'src/app.ts');
  git('commit', '-m', 'code');
  assert.deepEqual(calls(), ['types']);
  const code = head();
  write('notes.md', 'next');
  git('add', 'notes.md');
  git('commit', '-m', 'notes');
  run(...pushHook, updateRef(head(), 'topic', code) + updateRef(code, 'another'));
  assert.deepEqual(calls(), ['types', 'viewer']);
  write('src/app.ts', 'third');
  assert.match(run(...pushHook, updateRef(code), true), /differs from the intended/);
  assert.equal(git('show', ':src/app.ts'), 'second');
});

test('local checks: verified native results omit only the checked OS, with conservative cloud fallback', t => {
  const { git, write, run, calls } = fixture(t);
  git('switch', '-c', 'topic');
  write('crates/core/über\nfile.rs', 'rust');
  run(...changes, '', false, { NO_WASM: '1' });
  assert.deepEqual(calls(), ['native-fmt', 'native-lint', 'native-test', 'wasm-fmt']);
  git('add', 'crates/core');
  git('commit', '-m', 'core');
  git('push', 'origin', 'topic');
  run(...changes, '', false, { NO_WASM: '1' });
  const verify = ['node', ['scripts/task.mjs', 'verify', 'others']];
  assert.match(run(...verify, '', false, { NO_WASM: '1' }), /Matching local native/);
  assert.doesNotMatch(run(...verify, '', false, { CI: 'true' }), /Matching local native/);
  run(...changes);
  assert.equal(calls().at(-1), 'wasm-lint');
  git('mv', 'crates/core/über\nfile.rs', 'source.md');
  run(...changes);
  assert.equal(calls().at(-1), 'wasm-lint');
  assert.equal(calls().filter(c => c === 'native-test').length, 2);
  run(...changes, '', false, { TOOL_VERSION: 'next' });
  assert.equal(calls().filter(c => c === 'native-test').length, 3);
});

test('local checks: unknown base, failure, edits during checks, tool flags and forced full reruns', t => {
  const { git, run, write, calls, start, submit } = fixture(t);
  start();
  write('src/app.ts', 'new');
  git('add', 'src/app.ts');
  assert.match(submit([spec, 'src/app.ts'], true, { FAIL_CHECK: 'types' }), /checks.sh types/);
  assert.match(run(...changes, '', true, { MUTATE: '1' }), /inputs changed/);
  run(...changes);
  assert.equal(calls().filter(c => c === 'types').length, 3);
  git('update-ref', '-d', 'refs/remotes/origin/main');
  run(...changes);
  assert.ok(calls().includes('workflow'));
  const count = calls().length;
  run(...changes, '', false, { RUSTFLAGS: '-C debuginfo=1' });
  assert.ok(calls().length > count);
  const force = ['npm', ['run', 'check:all']];
  run(...force);
  const first = calls().length;
  run(...force);
  assert.equal(calls().length - first, 10);
  assert.match(run(...force, '', true, { FAIL_CHECK: 'types' }), /checks.sh types/);
  run(...changes);
  assert.equal(calls().filter(c => c === 'types').length, 7);
  write('scripts/config.js', 'test definition changed');
  const previous = calls().length;
  run(...changes);
  assert.equal(calls().length - previous, 10);
});

test('local checks: union of outgoing refs and unknown old tip, independent of stdin order', t => {
  const { git, write, head, calls, run } = fixture(t);
  const base = head();
  write('src/app.ts', 'code');
  git('add', 'src');
  git('commit', '-m', 'old code');
  const old = head();
  git('rm', 'src/app.ts');
  write('change-specs/note.md', 'notes');
  git('add', 'change-specs');
  git('commit', '-m', 'remove old code');
  run(...pushHook, updateRef(head(), 'one', base) + updateRef(head(), 'two', old));
  assert.deepEqual(calls(), ['types', 'viewer']);
  run(...pushHook, updateRef(head(), 'two', '1'.repeat(40)));
  assert.equal(calls().length, 10);
});

test('local checks: an unavailable WASM check is never marked passed', t => {
  const { write, calls, run } = fixture(t);
  write('crates/core/x.rs', 'code');
  for (let i = 0; i < 2; i++) {
    assert.match(run(...changes, '', false, { NO_WASM: '1' }), /unavailable wasm-lint/);
  }
  assert.equal(calls().length, 4);
  run(...changes);
  assert.deepEqual(calls().slice(4), ['wasm-lint']);
});

test('local checks: audits follow the manifests, are never reused and stay out of Stop', t => {
  const { git, write, calls, run } = fixture(t);
  git('switch', '-c', 'topic');
  write('Cargo.lock', 'lock');
  const audits = () => calls().filter(c => ['cargo-deny', 'npm-audit'].includes(c));
  run(...stop);
  assert.equal(calls().length, 8);
  assert.deepEqual(audits(), []);
  run(...changes);
  run(...changes);
  assert.deepEqual(audits(), ['cargo-deny', 'cargo-deny']);
  assert.equal(calls().length, 10);
  assert.match(run(...changes, '', true, { FAIL_CHECK: 'cargo-deny' }), /checks.sh cargo-deny/);
});

test('local checks: every lane finishes and all failures are named', t => {
  const { write, calls, run } = fixture(t);
  write('src/app.ts', 'code');
  write('crates/core/x.rs', 'code');
  const output = run(...changes, '', true, { FAIL_CHECK: 'types' });
  assert.match(output, /Failed: scripts\/checks.sh types$/);
  assert.equal(calls().length, 7);
  run(...changes);
  assert.equal(calls().length, 8, 'only the failed check runs again');
});

test('local checks: Stop reports a failure only once per turn', t => {
  const { write, run } = fixture(t);
  write('src/app.ts', 'code');
  const fail = { FAIL_CHECK: 'types' };
  assert.match(run(...stop, '{"stop_hook_active":false}', true, fail), /Local checks failed/);
  run(...stop, '{"stop_hook_active": true}', false, fail);
  assert.match(run(...stop, '{}', true, fail), /Local checks failed/);
});
