import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { browserSkip } from './support/browser.mjs';

// agent-browser installs whichever Chrome for Testing is current Stable, so the
// real-browser tests must accept any installed build, not one pinned version.
test('real-browser tests run with whichever Chrome for Testing build is installed', t => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown-browser-support-'));
  const saved = { HOME: process.env.HOME, SHAKEDOWN_BROWSER: process.env.SHAKEDOWN_BROWSER };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  });
  const skill = join(root, 'skill'), home = join(root, 'home');
  mkdirSync(join(skill, 'node_modules/.bin'), { recursive: true });
  writeFileSync(join(skill, 'node_modules/.bin/agent-browser'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  process.env.HOME = home;
  delete process.env.SHAKEDOWN_BROWSER;
  assert.match(String(browserSkip(skill)), /not found/);
  const build = join(home, '.agent-browser/browsers/chrome-160.0.0.0');
  mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'chrome'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  assert.equal(browserSkip(skill), false);
});
