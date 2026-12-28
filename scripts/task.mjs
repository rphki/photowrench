// One writer per checkout. Git and GitHub are authoritative, local metadata only
// records which branches we created and which PR/commit we last verified.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { localChecks, nativeVerified, inCloud } from './local-checks.mjs';
import { parseArgs } from 'node:util';
import { dispatch, reportRuns, selection as platformSelection } from './platform-checks.mjs';

const [command, ...args] = process.argv.slice(2);
const run = (bin, argv, options = {}) => execFileSync(bin, argv, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024, ...options,
})?.trimEnd();
const git = (...argv) => run('git', ['--literal-pathspecs', ...argv]);
const gh = (...argv) => run('gh', [...argv, '--repo', repo]);
const branch = () => git('branch', '--show-current');
const sha = (ref = 'HEAD') => git('rev-parse', '--verify', ref);
const status = () => git('status', '--porcelain', '--untracked-files=all');
const remote = name => git('ls-remote', '--heads', 'origin', 'refs/heads/' + name).split('\t')[0];
const read = file => existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const stemPattern = /^(PW|FIX)-\d{4}(?:-[a-z0-9]+){1,4}$/;
const branchFor = stem => (stem.startsWith('PW-') ? 'feature/' : 'fix/') + stem;
const specFor = stem => 'change-specs/' + stem + '.md';
let repo, stateFile, state, marker;
function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}
function save() {
  writeFileSync(stateFile + '.tmp', JSON.stringify(state, null, 2));
  renameSync(stateFile + '.tmp', stateFile);
}

// A hook may be disabled or run without write access. Task metadata is
// independent of this optional, short-lived reminder.
function reminder(name) {
  if (!existsSync(marker)) return;
  try {
    const turn = read(marker);
    if (!name) writeFileSync(marker, '{}');
    else if (turn.session && !turn.used) writeFileSync(marker, JSON.stringify({ ...turn, branch: name }));
  } catch {
    console.warn('Turn marker unavailable. Follow the submission checklist manually.');
  }
}

function pull(name) {
  const fields = 'number,url,state,isDraft,isCrossRepository,baseRefName,headRefName,headRefOid,mergeCommit,statusCheckRollup';
  const prs = JSON.parse(gh('pr', 'list', '--head', name, '--state', 'all', '--json', fields))
    .filter(pr => !pr.isCrossRepository && pr.headRefName === name);
  requireThat(prs.length <= 1 && (!prs.length || prs[0].baseRefName === 'main'),
    'Ambiguous PR or unexpected base. Inspect the branch on GitHub.');
  const known = state.tasks[name]?.number;
  requireThat(!known || known === prs[0]?.number, 'Previously verified PR missing or changed. Inspect GitHub.');
  return prs[0];
}

function report(pr) {
  if (!pr) return console.log('No PR found.');
  console.log(pr.url, pr.state, pr.isDraft ? 'draft' : '', pr.headRefOid);
  for (const check of pr.statusCheckRollup ?? []) {
    console.log(check.name ?? check.context, check.conclusion || check.state || check.status);
  }
}

async function cleanup(name) {
  const task = state.tasks[name];
  if (!task) return;
  let pr;
  try {
    pr = pull(name);
    report(pr);
    if (pr) await reportRuns(gh, name, pr.headRefOid);
  } catch (error) {
    console.warn('Previous PR status unavailable. Keeping branch.', error.message);
    return;
  }
  if (!task.created || !task.number || pr?.state !== 'MERGED' || !pr.mergeCommit?.oid ||
      !stemPattern.test(task.stem) || branchFor(task.stem) !== name || status() ||
      ![name, 'main'].includes(branch()) || !git('branch', '--list', name)) {
    console.log('Keeping previous branch: cleanup requires a clean checkout and a verified merged workflow PR.');
    return;
  }
  const ref = 'refs/heads/' + name;
  if (sha(ref) !== pr.headRefOid || task.verified !== pr.headRefOid) {
    console.log('Keeping previous branch: local or submitted tip differs from merged PR.');
    return;
  }
  if (git('worktree', 'list', '--porcelain').split('\n').includes('branch ' + ref) && branch() !== name) {
    console.log('Keeping previous branch: in use in another checkout.');
    return;
  }
  git('merge-base', '--is-ancestor', pr.mergeCommit.oid, 'origin/main');
  git('switch', 'main');
  git('merge', '--ff-only', 'origin/main');
  requireThat(sha() === sha('origin/main'), 'Local main differs from origin/main. Inspect before cleanup.');
  // A squash merge does not retain the old commits as ancestors. Compare the
  // final PR head instead and use an atomic compare-and-delete on this ref only.
  requireThat(!status() && branch() === 'main', 'Checkout changed during cleanup.');
  git('update-ref', '-d', ref, pr.headRefOid);
  delete state.tasks[name];
  save();
  console.log('Removed merged local branch', name);
}

async function start() {
  const [stem, mode] = args;
  if (mode === '--local') reminder(null);
  requireThat(stemPattern.test(stem) && args.length <= 2 && [undefined, '--resume', '--local'].includes(mode),
    'Usage: npm run task:start -- <spec-stem> [--resume|--local]');
  const name = branchFor(stem);
  const local = mode === '--local';
  const current = branch();
  requireThat(current, 'Detached HEAD. Inspect git status first.');
  const id = stem.split('-').slice(0, 2).join('-');
  const collision = file => file.startsWith(id + '-') && file !== stem + '.md';
  requireThat(!readdirSync('change-specs').some(collision), 'Spec ID already used in this checkout.');
  const existing = Boolean(git('branch', '--list', name));
  const known = state.tasks[name];
  if (!local) git('fetch', 'origin', 'refs/heads/main:refs/remotes/origin/main');
  const specs = git('ls-tree', '--name-only', 'origin/main:change-specs').split('\n');
  requireThat(!specs.some(collision), 'Spec ID already used on origin/main.');
  if (existing || known || mode === '--resume') {
    requireThat(existing && (known || mode === '--resume'), 'Existing branch needs explicit --resume after review.');
    if (!local) {
      const pr = pull(name);
      report(pr);
      requireThat(!pr || pr.state === 'OPEN', 'PR already merged or closed. Review before resuming.');
    }
    if (current !== name) {
      requireThat(!status(), 'Unfinished edits. Resolve ownership before switching tasks.');
      git('switch', name);
    }
  } else {
    requireThat(!specs.includes(stem + '.md') ||
      !isImplemented(git('show', 'origin/main:' + specFor(stem))),
      'Spec already implemented on main. Use a new ID.');
    const pattern = branchFor(id) + '-*';
    requireThat(!git('branch', '--list', pattern) &&
      (local || !git('ls-remote', '--heads', 'origin', 'refs/heads/' + pattern)),
      'Branch with this ID already exists. Review before resuming.');
    requireThat(current === 'main' || (current === state.last && !status()),
      'Review the current branch and unfinished work before starting another task.');
    if (!local) {
      requireThat(!pull(name), 'PR already exists. Review before resuming.');
      if (state.last) await cleanup(state.last);
    }
    git('switch', '--no-track', '-c', name, 'origin/main');
  }
  const task = state.tasks[name] ??= { stem, created: !existing };
  task.local = local;
  state.last = name;
  save();
  if (!local) reminder(name);
  console.log(name, local ? '(local only)' : '', '\n' + status());
}

// The status is in the front matter. Specs from before 2026-12-28 have it in the text.
function isImplemented(text) {
  const frontMatter = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)?.[1];
  const status = frontMatter?.match(/^status:\s*(\S+)/m)?.[1];
  return status ? status === 'implemented' : /^- \*\*Status:\*\* Implemented\s*$/m.test(text);
}

function selection(paths) {
  const staged = git('diff', '--cached', '--no-renames', '--name-only', '-z').split('\0');
  for (const file of paths) {
    requireThat(file && staged.includes(file), 'Stage and review an exact file path: ' + file);
    requireThat(!git('diff', '--name-only', '--', file) &&
      !git('ls-files', '--others', '--', file),
      'Staged and unstaged edits overlap. Separate them before submitting: ' + file);
  }
  return paths.length ? git('diff', '--cached', '--binary', '--', ...paths) : '';
}

async function submit(name, task) {
  // A submission attempt either completes the task or reports a blocker.
  reminder(null);
  const [reviewed, notes, ...paths] = args;
  requireThat(!task.local && reviewed === sha() && notes?.trim(),
    'Start in submission mode, review the full diff, then pass <HEAD SHA> "<test notes and limitations>" [staged paths...].');
  const spec = specFor(task.stem);
  const diff = selection(paths);
  requireThat(paths.includes(spec) || !git('status', '--porcelain', '--', spec),
    'Include the reviewed change spec in the submission.');
  requireThat(paths.includes(spec) || git('ls-tree', 'HEAD', '--', spec), 'Missing committed spec.');
  const text = readFileSync(spec, 'utf8');
  const title = text.match(/^# (.+)$/m)?.[1].trim() ?? '';
  const summary = text.match(/^## Summary\r?\n([\s\S]*?)(?=^## )/m)?.[1].trim();
  requireThat(title.startsWith(task.stem.split('-').slice(0, 2).join('-') + ': ') && summary &&
    isImplemented(text), 'Check spec ID, summary and implemented status.');
  let pr = pull(name);
  requireThat(!pr || (pr.state === 'OPEN' && !pr.isDraft), 'Review closed, merged or draft PR before proceeding.');
  const tip = remote(name);
  if (tip) git('merge-base', '--is-ancestor', tip, 'HEAD');
  requireThat(!pr || pr.headRefOid === tip, 'Remote and PR head disagree. Inspect before retrying.');
  const verification = await localChecks('submit', paths);
  requireThat(branch() === name && sha() === reviewed && selection(paths) === diff &&
    readFileSync(spec, 'utf8') === text,
    'Selection changed during checks. Review again.');
  if (paths.length) {
    git('commit', '--only', '-m', title, '--', ...paths);
    console.log('Committed', sha());
  }
  const head = sha();
  if (tip !== head) {
    git('push', 'origin', 'HEAD:refs/heads/' + name);
    console.log('Pushed', head);
  }
  if (!pr) {
    const body = '## Summary\n' + summary + '\n\n## Verification and limitations\nLocal checks: ' + verification + '. ' + notes;
    console.log(gh('pr', 'create', '--base', 'main', '--head', name, '--title', title, '--body', body));
  }
  pr = pull(name);
  requireThat(pr?.state === 'OPEN' && !pr.isDraft && pr.headRefOid === head && remote(name) === head,
    'PR or remote tip not yet verified. Inspect task:check and retry with the current SHA.');
  task.number = pr.number;
  task.verified = head;
  save();
  console.log('Verified', pr.url, head);
}

function targetBranch(name, explicit) {
  const target = explicit ?? name;
  requireThat(target && !target.startsWith('-'), 'Select a branch.');
  git('check-ref-format', 'refs/heads/' + target);
  requireThat(!state.tasks[target]?.local, 'Local only. Remote access disabled.');
  return target;
}

async function verify(name, task) {
  requireThat(!task?.local, 'Local only. Remote access disabled.');
  let plan = platformSelection(args);
  const target = targetBranch(name, plan.branch);
  const tip = remote(target);
  requireThat(tip, 'Remote branch not found. Push the reviewed revision first.');
  if (target === name) {
    requireThat(sha() === tip, 'Local and remote revisions differ. Review before dispatch.');
    if (status()) console.warn('Local changes are excluded. Testing only pushed commit', tip);
  } else console.log('Testing remote branch only. Local changes are excluded.');
  if (args.includes('others') && !plan.proof && target === name && !status() && nativeVerified()) {
    plan = platformSelection([...args, '--verified-local', tip]);
    console.log('Matching local native checks for', tip);
  }
  if (plan.proof) requireThat(target === name && plan.proof === tip && !status() &&
    !inCloud(),
    'Local verification requires a clean matching desktop checkout. Omit --verified-local otherwise.');
  await dispatch(gh, target, tip, plan);
}

async function check(name, task) {
  const { values } = parseArgs({ args, options: {
    watch: { type: 'boolean' }, run: { type: 'string' }, branch: { type: 'string' },
  } });
  requireThat(values.run === undefined || /^\d+$/.test(values.run), 'Expected a numeric run ID.');
  console.log(name, sha(), task ?? 'Unregistered branch', '\n' + status());
  if (task) console.log(git('diff', '--stat', 'origin/main...HEAD'));
  if (task?.local) return console.log('Local only. Remote status not queried.');
  const target = targetBranch(name, values.branch);
  const tip = remote(target);
  console.log('Remote:', tip || 'absent');
  const pr = state.tasks[target] && pull(target);
  if (state.tasks[target]) report(pr);
  if (!tip) return console.log('No remote branch to verify.');
  if (target === name && tip !== sha()) {
    console.warn('Remote revision differs from local HEAD.');
    requireThat(!values.watch, 'Cannot watch a different revision.');
  }
  if (pr?.state === 'OPEN') requireThat(pr.headRefOid === tip, 'PR and branch disagree.');
  await reportRuns(gh, target, tip, values.watch, values.run, () => remote(target));
}

try {
  const origin = git('config', '--get', 'remote.origin.url');
  repo = origin.match(/^(?:https:\/\/|git@|ssh:\/\/git@)github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1];
  requireThat(repo, 'Expected a GitHub origin.');
  stateFile = join(git('rev-parse', '--absolute-git-dir'), 'photowrench-tasks.json');
  marker = join(git('rev-parse', '--absolute-git-dir'), 'photowrench-turn.json');
  state = read(stateFile);
  state.tasks ??= {};
  requireThat(!state.repo || state.repo === repo, 'Origin changed. Review local task records.');
  state.repo = repo;
  const name = branch();
  const task = state.tasks[name];
  if (command === 'start') await start();
  else if (command === 'verify') await verify(name, task);
  else if (command === 'check') await check(name, task);
  else if (command === 'submit' && task && name === branchFor(task.stem)) await submit(name, task);
  else throw new Error('Start or resume the task on its own branch first.');
} catch (error) {
  console.error(error.message, '\nInspect git status and npm run task:check before retrying.');
  process.exitCode = 1;
}
