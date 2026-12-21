import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';

const desktop = ['linux', 'macos', 'windows'];
const platforms = [...desktop, 'web'];
const fields = 'databaseId,workflowName,event,headBranch,headSha,status,conclusion,displayTitle,url';
const workflow = 'ci.yml';

function ensure(ok, message) {
  if (!ok) throw new Error(message);
}

export function selection(args, host = process.platform) {
  const { values, positionals } = parseArgs({
    args, allowPositionals: true,
    options: {
      branch: { type: 'string' }, build: { type: 'boolean' },
      'verified-local': { type: 'string' },
    },
  });
  const targets = new Set();
  const local = { darwin: 'macos', linux: 'linux', win32: 'windows' }[host];
  const proof = values['verified-local'];
  if (proof !== undefined) {
    ensure(positionals.includes('others') && /^[a-f0-9]{40}$/.test(proof),
      'Use --verified-local <full checked SHA> only with others.');
  }
  for (const target of positionals) {
    if (target === 'others' || target === 'all') {
      for (const os of target === 'all' ? platforms : desktop) {
        if (target === 'all' || !proof || os !== local) targets.add(os);
      }
    } else {
      ensure(platforms.includes(target), 'Unknown platform: ' + target);
      targets.add(target);
    }
  }
  ensure(targets.size, 'Choose linux, macos, windows, web, others or all.');
  return { targets: [...targets], build: !!values.build, branch: values.branch, proof };
}

function list(gh, branch) {
  return JSON.parse(gh('run', 'list', '--workflow', workflow, '--event', 'workflow_dispatch',
    '--branch', branch, '--json', fields, '--limit', '100'))
    .filter(r => r.workflowName === 'Platform Checks' && r.headBranch === branch);
}

function view(gh, id) {
  const run = JSON.parse(gh('run', 'view', String(id), '--json', fields));
  ensure(run.workflowName === 'Platform Checks' && run.event === 'workflow_dispatch' &&
    String(run.databaseId) === String(id), 'Expected a manual Platform Checks run.');
  return run;
}

function display(run, expected) {
  const result = run.headSha !== expected ? 'superseded' : run.conclusion || run.status;
  console.log('Platform Checks', run.databaseId, result, run.headSha, run.url);
}

export async function dispatch(gh, branch, expected, plan) {
  const request = randomUUID();
  const inputs = { request, expected_sha: expected, build: plan.build };
  for (const os of platforms) inputs[os] = plan.targets.includes(os);
  console.log('Requesting', branch, expected, plan.targets.join(', '),
    plan.build ? 'checks and builds' : 'checks only', request);
  const output = gh('workflow', 'run', workflow, '--ref', branch,
    ...Object.entries(inputs).flatMap(([key, value]) => ['-f', key + '=' + value]));
  // Older gh versions may omit the URL. Correlate by UUID, never by list position.
  const id = output.match(/actions\/runs\/(\d+)/)?.[1];
  if (id) console.log(output);
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await sleep(1500);
    const run = id ? view(gh, id) : list(gh, branch).find(r => r.displayTitle.endsWith(request));
    if (!run) continue;
    display(run, expected);
    ensure(run.headBranch === branch && run.headSha === expected && run.displayTitle.endsWith(request),
      'Dispatched revision or request differs. Inspect the run.');
    return;
  }
  throw new Error('Request sent but not yet located. Check Actions for ' + request + ' before retrying.');
}

export async function reportRuns(gh, branch, expected, watch = false, id, current = () => expected) {
  const runs = id ? [view(gh, id)] : list(gh, branch);
  for (const run of runs) ensure(run.headBranch === branch, 'Run belongs to another branch.');
  const matching = runs.filter(r => r.headSha === expected);
  if (!matching.length) {
    if (runs.length) display(runs[0], expected);
    ensure(!id, 'Run is for a different revision.');
    return console.log('No platform checks requested for this revision.');
  }
  for (const run of matching) display(run, expected);
  if (!watch) return;
  ensure(matching.length === 1, 'Multiple requests. Select one with --run <id>.');
  let [run] = matching;
  while (run.status !== 'completed') {
    await sleep(15000);
    run = view(gh, run.databaseId);
    ensure(run.headBranch === branch && run.headSha === expected && current() === expected,
      'Revision changed. This run is superseded.');
    display(run, expected);
  }
  ensure(run.conclusion === 'success', 'Inspect platform check result: ' + run.url);
}
