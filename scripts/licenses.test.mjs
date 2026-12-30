import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { acceptedLicenses, chooseLicenses, compact, copyrightLines } from './licenses.mjs';

const accepted = ['MIT', 'Apache-2.0', 'Apache-2.0 WITH LLVM-exception', 'BSD-3-Clause'];

test('only approved licenses pass', () => {
  assert.deepEqual(chooseLicenses('MIT', accepted), ['MIT']);
  assert.deepEqual(chooseLicenses('(GPL-3.0-only OR MIT)', accepted), ['MIT']);
  assert.deepEqual(chooseLicenses('Apache-2.0 WITH LLVM-exception', accepted), ['Apache-2.0 WITH LLVM-exception']);
  assert.deepEqual(chooseLicenses('MIT AND (LGPL-2.1-only OR BSD-3-Clause)', accepted), ['MIT', 'BSD-3-Clause']);
  for (const bad of [undefined, '', 'GPL-3.0-only', 'LGPL-2.1-only', 'MIT AND GPL-2.0-only', 'UNLICENSED', 'SEE LICENSE IN x', '(MIT', 'MIT MIT'])
    assert.equal(chooseLicenses(bad, accepted), null, String(bad));
});

test('the approved list has no GPL or LGPL and matches deny.toml', () => {
  const list = acceptedLicenses(readFileSync('about.toml', 'utf8'));
  assert.ok(list.includes('MIT') && !list.some(id => /GPL/.test(id)));
  const deny = acceptedLicenses(readFileSync('deny.toml', 'utf8').replace(/^allow = /m, 'accepted = '));
  assert.deepEqual([...deny].sort(), [...list].sort());
});

test('copyright lines leave out templates and prose', () => {
  const text = '  Copyright (c) 2020 A\n// Copyright 2021 B\nCopyright [yyyy] [name of copyright owner]\n' +
    'copyright notice that is included\n(c) You must retain, in the Source form\nCopyright (c) <year> <copyright holders>\nCopyright (c) 2020 A';
  assert.deepEqual(copyrightLines(text), ['Copyright (c) 2020 A', 'Copyright 2021 B']);
});

test('LICENSE names the owner, the standard text for other packages does not', () => {
  const own = readFileSync('LICENSE', 'utf8');
  const standard = readFileSync('third-party/texts/Apache-2.0.txt', 'utf8');
  assert.deepEqual(copyrightLines(own), ['Copyright 2026 Raphael Kirchner']);
  assert.ok(!own.includes('[yyyy]'));
  assert.deepEqual(copyrightLines(standard), []);
  assert.match(standard, /Apache License\s+Version 2\.0/);
});

test('texts are stored once', () => {
  const list = compact([{ name: 'b', version: '1', text: 'T' }, { name: 'a', version: '1', text: 'T' }]);
  assert.deepEqual(list, { packages: [{ name: 'a', version: '1', text: 0 }, { name: 'b', version: '1', text: 0 }], texts: ['T'] });
});
