import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('CLI entrypoints run through a symlinked skill directory', t => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-entry-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const link = join(dir, 'shakedown');
  symlinkSync(resolve('skill/shakedown'), link, 'dir');
  for (const name of ['validate-report', 'codify', 'measure', 'png-crop', 'vision-compare', 'design-compare', 'validate-plan', 'render-plan']) {
    const result = spawnSync(process.execPath, [join(link, 'scripts', `${name}.mjs`)], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, name);
    assert.ok(result.stdout || result.stderr, `${name} must produce output`);
  }
});
