// Selection is based on Git changes. Reuse depends on the contents actually checked.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync, renameSync, mkdirSync, rmSync } from 'node:fs';
import { hostname, homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const front = ['types', 'viewer'];
const native = ['native-fmt', 'native-lint', 'native-test'];
const wasm = ['wasm-fmt', 'wasm-lint'];
const core = [...front, ...native, ...wasm, 'workflow'];
// Audits depend on newly published advisories, so their results are never reused.
const audits = ['cargo-deny', 'npm-audit'];
const all = [...core, ...audits];
// Checks of one lane share build output and run in order. The lanes run in parallel.
const lanes = [front, [...native, ...wasm], ['workflow'], audits];
const fast = new Set(['types', 'native-fmt', 'native-lint', 'wasm-fmt', 'wasm-lint']);
const cloudKeys = ['CI', 'CODESPACES', 'CODEX_CLOUD', 'CLAUDE_CODE_REMOTE', 'CURSOR_CLOUD_AGENT'];
export const inCloud = () => cloudKeys.some(k => process.env[k] && process.env[k] !== 'false');

export function groups(path, special = false) {
  if (special) return all;
  if (['.gitignore', 'LICENSE', 'NOTICE'].includes(path) || path.endsWith('.md')) return [];
  const base = path.split('/').at(-1);
  if (['Cargo.toml', 'Cargo.lock', 'deny.toml'].includes(base)) return [...core, 'cargo-deny'];
  if (['package.json', 'package-lock.json'].includes(base)) return [...core, 'npm-audit'];
  const config = /^(build\.rs|.*lock(?:\.json|\.yaml)?|.*\.config\..*|tsconfig.*\.json|rust-toolchain.*|tauri\.conf\.json|\.gitignore)$/;
  if (config.test(base) || /(^|\/)\.(cargo|github|githooks)\//.test(path)) return core;
  if (/^src\/lib\/i18n\/[^/]+\.json$/.test(path)) return core;
  if (path === 'src/lib/wasm/photowrench_wasm.d.ts') return [...front, ...wasm];
  if (/^(src|static)\//.test(path)) return front;
  if (path.startsWith('src-tauri/')) return native;
  if (path.startsWith('crates/core/')) return [...native, ...wasm];
  if (path.startsWith('crates/wasm/')) return wasm;
  return core;
}

const git = (...args) => execFileSync('git', ['--literal-pathspecs', ...args], {
  maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
});
const text = (...args) => git(...args).toString().trimEnd();
const paths = (...args) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  .decode(git(...args)).split('\0').slice(0, -1);

function diff(...args) {
  const raw = paths('diff', '--raw', '--no-renames', '--ignore-submodules=none', '-z', ...args, '--');
  const changes = [];
  for (let i = 0; i < raw.length; i += 2) {
    const [old, next, , , status] = raw[i].slice(1).split(' ');
    if (status === 'U') throw new Error('Resolve unmerged files before checking.');
    const special = [old, next].some(m => !['000000', '100644', '100755'].includes(m));
    changes.push({ path: raw[i + 1], special });
  }
  return changes;
}

function branchDiff(tip) {
  let base;
  try {
    base = text('merge-base', 'origin/main', tip);
  } catch {
    console.warn('No reliable origin/main merge base. Selecting all checks.');
    return [{ path: '(unknown base)', special: true }];
  }
  return diff(base, tip);
}

function untracked() {
  return paths('ls-files', '--others', '--exclude-standard', '-z')
    .map(path => ({ path, special: !lstatSync(path).isFile() }));
}

function pushDiff(input) {
  const changes = [], mismatches = [];
  for (const line of input.split('\n').filter(Boolean)) {
    const [, local, , old] = line.split(' ');
    if (![local, old].every(id => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(id)))
      throw new Error('Invalid pre-push ref update.');
    if (/^0+$/.test(local)) continue; // deletion
    const tip = text('rev-parse', '--verify', local + '^{commit}');
    changes.push(...branchDiff(tip));
    if (!/^0+$/.test(old)) {
      try { changes.push(...diff(old, tip)); }
      catch { changes.push({ path: '(unknown remote tip)', special: true }); }
    }
    mismatches.push(...diff(tip));
  }
  return { changes, mismatches: [...mismatches, ...untracked()] };
}

function plan(mode, selected, input) {
  let changes, mismatches = [];
  if (mode === 'all') return all;
  if (mode === 'push') {
    ({ changes, mismatches } = pushDiff(input));
  } else {
    const staged = diff('--cached');
    const local = [...diff(), ...untracked()];
    if (mode === 'commit') {
      changes = staged;
      mismatches = local;
    } else if (mode === 'submit') {
      changes = [...branchDiff('HEAD'), ...staged.filter(c => selected.includes(c.path))];
      mismatches = [...local, ...staged.filter(c => !selected.includes(c.path))];
    } else {
      changes = [...branchDiff('HEAD'), ...staged, ...local];
    }
  }
  const wanted = new Set(changes.flatMap(c => groups(c.path, c.special)));
  const checks = all.filter(c => wanted.has(c) && (mode !== 'commit' || fast.has(c)) &&
    (mode !== 'stop' || !audits.includes(c)));
  const conflict = mismatches.find(c => groups(c.path, c.special).some(g => checks.includes(g)));
  if (conflict) throw new Error('Working tree differs from the intended ' + mode +
    ' inputs at ' + JSON.stringify(conflict.path) + '. Align those inputs before retrying.');
  return checks;
}

const hash = data => createHash('sha256').update(data).digest('hex');
const cacheDir = () => join(text('rev-parse', '--absolute-git-dir'), 'photowrench-checks');
function version(command, ...args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

function fingerprint(checks) {
  const rust = checks.some(c => native.includes(c) || wasm.includes(c));
  const tools = rust ? [version('rustc', '-vV'), version('cargo', '-V'),
    version('rustfmt', '--version'), version('cargo', 'clippy', '--version')] : [];
  // Apple's Git exports the default SDKROOT in hooks, even when the caller did not.
  if (rust && process.platform === 'darwin') {
    tools.push(process.env.SDKROOT || version('xcrun', '--show-sdk-path'));
  }
  const flags = Object.entries(process.env).sort();
  if (rust) tools.push(flags.filter(([k]) =>
    /^(RUST|CARGO_|CC$|CXX$|CFLAGS|LDFLAGS|MACOSX_|DEVELOPER_DIR|TAURI_)/.test(k)));
  const common = [hostname(), process.platform, process.arch, inCloud(), process.execPath,
    process.version, flags.filter(([k]) => /^(NODE_OPTIONS|NODE_ENV|VITE_|CI$)/.test(k)),
    version('bash', '-c', 'npm --version')];
  const files = paths('ls-files', '-co', '--exclude-standard', '-z');
  const cargo = process.env.CARGO_HOME || join(homedir(), '.cargo');
  const extras = ['node_modules/.package-lock.json', '.env', '.env.local', '.env.production',
    '.env.production.local', '.env.development', '.env.development.local',
    join(cargo, 'config'), join(cargo, 'config.toml')];
  const inputs = new Map(checks.map(c => [c, []]));
  let reusable = !tools.includes(null) && !common.includes(null);
  for (const path of [...new Set([...files, ...extras])].sort()) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    const relevant = groups(path, !stat.isFile()).filter(c => inputs.has(c));
    if (!relevant.length) continue;
    if (!stat.isFile()) {
      reusable = false;
      continue;
    }
    const file = [path, stat.mode & 0o111, hash(readFileSync(path))];
    for (const c of relevant) inputs.get(c).push(file);
  }
  const keys = {};
  for (const [check, files] of inputs) {
    const compiler = native.includes(check) || wasm.includes(check) ? tools : [];
    keys[check] = hash(JSON.stringify([check, common, compiler, files]));
  }
  return { keys, reusable };
}

function hit(dir, check, key) {
  try { return readFileSync(join(dir, check), 'utf8') === key; }
  catch { return false; }
}

export function nativeVerified() {
  if (inCloud() || process.env.CARGO_BUILD_TARGET) return false;
  try {
    const dir = cacheDir();
    const { keys, reusable } = fingerprint(native);
    return reusable && native.every(c => hit(dir, c, keys[c]));
  } catch { return false; }
}

function runCheck(check) {
  return new Promise(resolve => {
    const child = spawn('bash', ['scripts/checks.sh', check], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', data => { output += data; });
    }
    child.on('error', error => resolve({ ok: false, output: error.message }));
    child.on('close', code => resolve({ ok: code === 0, output: output.trimEnd() }));
  });
}

export async function localChecks(mode, selected = [], input = '') {
  const checks = plan(mode, selected, input);
  const summary = { ran: [], reused: [], unavailable: [], outside: all.filter(c => !checks.includes(c)) };
  const report = () => Object.entries(summary).filter(([, list]) => list.length)
    .map(([label, list]) => label + ' ' + list.join(', ')).join(' | ');
  if (!checks.length) {
    const message = 'No applicable local checks. ' + report();
    console.log(message);
    return message;
  }

  const dir = cacheDir();
  mkdirSync(dir, { recursive: true });
  const before = fingerprint(checks);
  const pending = checks.filter(c => {
    if (c === 'wasm-lint' && !version('rustup', 'target', 'list', '--installed')
      ?.split(/\s+/).includes('wasm32-unknown-unknown')) {
      summary.unavailable.push(c);
      console.warn('WASM Clippy unavailable. Install with rustup target add wasm32-unknown-unknown.');
      return false;
    }
    if (c === 'cargo-deny' && !version('cargo', 'deny', '--version')) {
      summary.unavailable.push(c);
      console.warn('cargo deny unavailable. Install with cargo install cargo-deny --locked.');
      return false;
    }
    if (mode !== 'all' && !audits.includes(c) && before.reusable && hit(dir, c, before.keys[c])) {
      summary.reused.push(c);
      return false;
    }
    return true;
  });
  if (!pending.length) {
    console.log('Local checks:', report());
    return report();
  }
  // Invalidate before execution, including a forced rerun that fails or is interrupted.
  for (const c of pending) rmSync(join(dir, c), { force: true });
  try {
    const failed = [];
    await Promise.all(lanes.map(async lane => {
      for (const c of lane.filter(c => pending.includes(c))) {
        const { ok, output } = await runCheck(c);
        console.log('==>', c, ok ? 'passed' : 'failed');
        if (!ok && output) console.error(output);
        (ok ? summary.ran : failed).push(c);
      }
    }));
    summary.ran.sort((a, b) => all.indexOf(a) - all.indexOf(b));
    if (failed.length) throw new Error('Failed: ' + failed.map(c => 'scripts/checks.sh ' + c).join(', '));
  } finally {
    const after = fingerprint(checks);
    if (JSON.stringify(before) !== JSON.stringify(after) ||
        JSON.stringify(plan(mode, selected, input)) !== JSON.stringify(checks))
      throw new Error('Check inputs changed while verifying. Review the changes and retry.');
    if (after.reusable) for (const c of summary.ran.filter(c => !audits.includes(c))) {
      const file = join(dir, c);
      const tmp = file + '.' + randomUUID();
      writeFileSync(tmp, after.keys[c]);
      renameSync(tmp, file);
    }
  }
  console.log('Local checks:', report());
  return report();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const mode = process.argv[2];
    if (!['all', 'review', 'commit', 'push', 'stop'].includes(mode)) throw new Error('Invalid check mode');
    await localChecks(mode, [], mode === 'push' ? readFileSync(0, 'utf8') : '');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
