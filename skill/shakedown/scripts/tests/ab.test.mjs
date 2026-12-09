import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, copyFileSync, chmodSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const wrapper = resolve(import.meta.dirname, '../ab');
function fixture(t, install) {
  const root = mkdtempSync(join(tmpdir(), 'shakedown-ab-'));
  assert.ok(existsSync(wrapper), 'missing scripts/ab wrapper contract');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scripts = join(root, 'skill', 'scripts');
  mkdirSync(scripts, { recursive: true });
  const ab = join(scripts, 'ab');
  copyFileSync(wrapper, ab); chmodSync(ab, 0o755);
  if (install) {
    const bin = join(root, 'skill', 'node_modules', '.bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'agent-browser'), '#!/bin/sh\nprintf "%s\\n" "$@"\nexit 23\n', { mode: 0o755 });
  }
  return { root, ab };
}
test('resolves the skill-local executable and forwards arguments and exit status', t => {
  const { root, ab } = fixture(t, true);
  const result = spawnSync(ab, ['--session', 'a b', 'snapshot'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 23);
  assert.equal(result.stdout, '--session\na b\nsnapshot\n');
});
test('missing local dependency fails clearly without global fallback', t => {
  const { root, ab } = fixture(t, false);
  const global = join(root, 'global'); mkdirSync(global);
  writeFileSync(join(global, 'agent-browser'), '#!/bin/sh\necho GLOBAL_FALLBACK\n', { mode: 0o755 });
  const result = spawnSync(ab, ['--version'], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${global}:${process.env.PATH}` } });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /local.*agent-browser|agent-browser.*local/i);
  assert.match(result.stderr, /scripts\/doctor\.mjs --fix/);
  assert.match(result.stderr, /ask the user, then run: node .*\/scripts\/doctor\.mjs --fix/);
  assert.doesNotMatch(result.stdout, /GLOBAL_FALLBACK/);
});
test('refuses close --all in any position without launching the browser', t => {
  const { root, ab } = fixture(t, true);
  for (const args of [['close', '--all'], ['--session', 'x', 'close', '--all'], ['--all', '--session', 'x', 'close']]) {
    const result = spawnSync(ab, args, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 2, args.join(' '));
    assert.equal(result.stderr, 'shakedown: close --all also closes browsers other agents own; run close with your own --session\n');
    assert.equal(result.stdout, '');
  }
  const own = spawnSync(ab, ['--session', 'x', 'close'], { cwd: root, encoding: 'utf8' });
  assert.equal(own.status, 23);
  assert.equal(own.stdout, '--session\nx\nclose\n');
});
