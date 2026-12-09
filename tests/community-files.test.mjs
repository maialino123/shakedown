import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, path), 'utf8');

test('bug report form requires the doctor output', () => {
  const form = read('.github/ISSUE_TEMPLATE/bug-report.yml');
  const block = form.split(/\n  - type: /).find(item => /\n    id: doctor\n/.test(item));
  assert.ok(block, 'bug form has a field with id doctor');
  assert.ok(block.startsWith('textarea'), 'doctor field is a textarea');
  assert.match(block, /\n    validations:\n      required: true/, 'doctor field is required');
});

test('community files name doctor by its real script path', () => {
  for (const path of ['.github/ISSUE_TEMPLATE/bug-report.yml', 'CONTRIBUTING.md']) {
    const scripts = [...read(path).matchAll(/<skill-dir>\/scripts\/([a-z-]+\.mjs)/g)].map(match => match[1]);
    assert.ok(scripts.includes('doctor.mjs'), `${path}: names doctor.mjs`);
    for (const name of scripts) assert.ok(existsSync(resolve(root, 'skill/shakedown/scripts', name)), `${path}: ${name} exists`);
  }
});
