// Writes the list of third-party licenses into a finished build, so it ships with the app and works
// offline: node scripts/licenses.mjs build | build-web
// Sources: cargo-about for Rust crates, the modules in the bundle for npm packages (recorded by the
// plugin in vite.config.js) and third-party/ for everything else. Stops at any license that is not
// in the `accepted` list of about.toml.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILE = 'third-party-licenses.json';
// Written by the plugin in vite.config.js.
const BUNDLED = '.svelte-kit/bundled-packages.json';
const DESKTOP = ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'x86_64-pc-windows-msvc', 'x86_64-unknown-linux-gnu'];

const read = path => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const json = path => JSON.parse(read(path));
const run = (command, ...args) => execFileSync(command, args, {
  encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'],
});

/** The `accepted` list of about.toml, without comments. */
export function acceptedLicenses(toml) {
  const list = /^accepted\s*=\s*\[([^\]]*)\]/m.exec(toml.replace(/^\s*#.*$/gm, ''));
  if (!list) throw new Error('No accepted licenses in about.toml');
  return [...list[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
}

/** The licenses that apply under an SPDX expression, all of them accepted, or null. */
export function chooseLicenses(expression, accepted) {
  const tokens = (expression ?? '').match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  const any = () => {
    const options = [all()];
    while (tokens[at] === 'OR') { at++; options.push(all()); }
    return options.find(Boolean) ?? null;
  };
  const all = () => {
    const parts = [one()];
    while (tokens[at] === 'AND') { at++; parts.push(one()); }
    return parts.every(Boolean) ? parts.flat() : null;
  };
  const one = () => {
    if (tokens[at] === '(') {
      at++;
      const inner = any();
      return tokens[at++] === ')' ? inner : null;
    }
    let id = tokens[at++];
    if (tokens[at] === 'WITH') { id += ' WITH ' + tokens[at + 1]; at += 2; }
    return accepted.includes(id) ? [id] : null;
  };
  const chosen = any();
  return at === tokens.length ? chosen : null;
}

/** Copyright lines of a license text, without the placeholders of license templates. */
export function copyrightLines(text) {
  return [...new Set(text.split('\n')
    .map(line => line.replace(/^[\s/*#>-]+|[\s*]+$/g, ''))
    .filter(line => /^(copyright\b|portions copyright|(\(c\)|©) *\d{4})/i.test(line) &&
      /\d{4}|©|\(c\)/i.test(line) && !/yyyy|[<{[]year|<copyright holders?>/i.test(line)))];
}

/** License and notice files of a package. */
function licenseFiles(dir) {
  return readdirSync(dir)
    .filter(file => /^(licen[cs]e|copying|copyright|notice)/i.test(file) && !/\.(spdx|html)$/i.test(file))
    .map(file => join(dir, file))
    .flatMap(path => lstatSync(path).isDirectory() ? readdirSync(path).map(f => join(path, f)) : [path])
    .filter(path => lstatSync(path).isFile())
    .map(path => ({ name: basename(path), text: read(path) }));
}

const isText = {
  'Apache-2.0': text => /Apache License\s+Version 2\.0/.test(text) && /TERMS AND CONDITIONS/.test(text),
  MIT: text => /Permission is hereby granted, free of charge/.test(text),
};

/**
 * The entry of a package. `texts` maps the chosen licenses to a text, or to null where only the
 * standard text is known. The package's own file wins over a standard text.
 */
function entry({ name, version, url, dir, texts, authors }, override = {}) {
  const files = dir ? licenseFiles(dir) : [];
  const own = override.file ? [read(override.file)] : [];
  let copyright = override.copyright
    ? [override.copyright]
    : [...new Set([...own, ...files.map(f => f.text)].flatMap(copyrightLines))];
  if (!copyright.length) copyright = authors;
  if (!own.length) {
    for (const [id, { text, standard }] of Object.entries(texts)) {
      const file = standard && files.find(f => isText[id]?.(f.text));
      const best = file ? file.text : text;
      if (!best) throw new Error(`No text of the ${id} license for ${name} ${version}. Add it to third-party/extras.json.`);
      own.push(best.replace(/^Copyright \(c\) <year> <copyright holders>$/m, copyright.map(c => 'Copyright (c) ' + c).join('\n')));
    }
  }
  own.push(...files.filter(f => /^notice/i.test(f.name)).map(f => f.text));
  return {
    name, version, url, license: Object.keys(texts).join(' AND '), copyright: copyright.join('\n') || 'No copyright notice in the package',
    text: own.map(t => t.replace(/^\n+|\s+$/g, '')).join('\n\n' + '-'.repeat(72) + '\n\n'),
  };
}

function crates(manifest, targets, overrides) {
  run('cargo', 'fetch', '--locked', '--manifest-path', manifest);
  const found = JSON.parse(run('cargo', 'about', 'generate', '--format', 'json', '--fail', '--frozen',
    '--config', 'about.toml', '--manifest-path', manifest, ...targets.flatMap(t => ['--target', t])));
  const packages = new Map();
  for (const { id, text, source_path, used_by } of found.licenses) {
    for (const { crate } of used_by) {
      if (!crate.source) continue; // this workspace
      if (!packages.has(crate.id)) packages.set(crate.id, { crate, texts: {} });
      packages.get(crate.id).texts[id] = { text, standard: !source_path };
    }
  }
  const missing = found.crates.map(c => c.package).filter(c => c.source && !packages.has(c.id));
  if (missing.length) throw new Error('No license for ' + missing.map(c => c.name).join(', '));
  return [...packages.values()].map(({ crate, texts }) => entry({
    name: crate.name, version: crate.version, texts, dir: dirname(crate.manifest_path),
    url: `https://crates.io/crates/${crate.name}/${crate.version}`,
    authors: crate.authors.map(a => a.replace(/\s*<[^>]*>/, '')),
  }, overrides[crate.name]));
}

function npmPackages(accepted, overrides) {
  return json(BUNDLED).map(dir => {
    const pkg = json(join(dir, 'package.json'));
    const chosen = chooseLicenses(pkg.license, accepted);
    if (!chosen) throw new Error(`License of ${pkg.name} ${pkg.version} is not approved: ${pkg.license ?? 'unknown'}`);
    // Vite's file continues with the licenses of its own build tools, which do not ship.
    const files = licenseFiles(dir).map(f => f.text.split('\n# Licenses of bundled dependencies')[0]);
    const texts = Object.fromEntries(chosen.map(id => {
      const text = files.find(t => isText[id]?.(t)) ?? (files.length === 1 && chosen.length === 1 ? files[0] : null);
      return [id, { text: text ?? (id === 'Apache-2.0' ? read('third-party/texts/Apache-2.0.txt') : null) }];
    }));
    const copyright = [...new Set(files.flatMap(copyrightLines))].join('\n');
    return entry({
      name: pkg.name, version: pkg.version, texts, authors: [pkg.author?.name ?? pkg.author].filter(Boolean),
      url: `https://www.npmjs.com/package/${pkg.name}/v/${pkg.version}`,
    }, { ...(copyright && { copyright }), ...overrides[pkg.name] });
  });
}

/** The standard library is part of every Rust program. Its notices come with the compiler. */
function rustLibrary() {
  const path = join(run('rustc', '--print', 'sysroot').trim(), 'share/doc/rust/COPYRIGHT-library.html');
  if (!existsSync(path)) throw new Error('The Rust toolchain has no ' + path);
  const entities = { lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'", nbsp: ' ', amp: '&' };
  const text = read(path).replace(/<head>.*?<\/head>/s, '').replace(/<[^>]+>/g, '')
    .replace(/&(lt|gt|quot|#39|#x27|nbsp|amp);/g, (_, name) => entities[name])
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return {
    name: 'Rust standard library', version: run('rustc', '--version').split(' ')[1],
    url: 'https://www.rust-lang.org', license: 'MIT OR Apache-2.0',
    copyright: 'Copyright (c) The Rust Project Contributors', text,
  };
}

function components(app, extras, accepted, versions) {
  return extras.components.filter(c => c.apps.includes(app)).map(({ file, tied, apps, ...c }) => {
    if (!chooseLicenses(c.license, accepted)) throw new Error(`License of ${c.name} is not approved: ${c.license}`);
    if (tied && !versions.has(tied)) console.warn(`${tied} is no longer in use. Check "${c.name}" in third-party/extras.json.`);
    const text = read(file).trim();
    return { ...c, copyright: c.copyright ?? copyrightLines(text).join('\n'), text };
  });
}

/** Stores every text once: many packages share the same one. */
export function compact(entries) {
  const texts = [], index = new Map();
  const packages = entries
    .sort((a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en'))
    .map(({ text, ...rest }) => {
      if (!index.has(text)) index.set(text, texts.push(text) - 1);
      return { ...rest, text: index.get(text) };
    });
  return { packages, texts };
}

function main([out, checkout]) {
  const accepted = acceptedLicenses(read('about.toml'));
  const extras = json('third-party/extras.json');
  if (out === '--crate') {
    const list = crates(join(checkout, 'Cargo.toml'), ['x86_64-unknown-linux-gnu'], extras.overrides);
    writeFileSync('third-party/gst-plugin-tauri.json', JSON.stringify(compact(list), null, 1) + '\n');
    return;
  }
  if (!['build', 'build-web'].includes(out)) throw new Error('Usage: node scripts/licenses.mjs build|build-web');
  try {
    execFileSync('cargo', ['about', '--version'], { stdio: 'ignore' });
  } catch {
    throw new Error('cargo-about is missing. Install it with: cargo install cargo-about --locked --features cli');
  }
  const web = out === 'build-web';
  const rust = web
    ? crates('crates/wasm/Cargo.toml', ['wasm32-unknown-unknown'], extras.overrides)
    : crates('src-tauri/Cargo.toml', DESKTOP, extras.overrides);
  const npm = npmPackages(accepted, extras.overrides);
  const cli = json('node_modules/@tauri-apps/cli/package.json').version;
  const versions = new Set([...rust.map(c => `${c.name}@${c.version}`), `@tauri-apps/cli@${cli}`]);
  const entries = [...rust, ...npm, rustLibrary(), ...components(web ? 'web' : 'desktop', extras, accepted, versions)];
  if (!web) {
    const { packages, texts } = json('third-party/gst-plugin-tauri.json');
    const known = new Set(entries.map(e => e.name + ' ' + e.version));
    for (const p of packages) {
      const ok = p.license.split(' AND ').every(id => accepted.includes(id));
      if (!ok) throw new Error(`License of ${p.name} is not approved: ${p.license}`);
      if (!known.has(p.name + ' ' + p.version)) entries.push({ ...p, text: texts[p.text] });
    }
  }
  const list = compact(entries);
  writeFileSync(join(out, FILE), JSON.stringify(list));
  console.log(`Third-party licenses: ${list.packages.length} packages in ${join(out, FILE)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error('Third-party licenses:', error.message);
    process.exitCode = 1;
  }
}
