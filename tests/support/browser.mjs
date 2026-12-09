// Real-browser tests need the skill's local agent-browser and an installed Chrome for Testing build.
// They run automatically when both are present and skip otherwise, so CI without a browser
// stays green. Set SHAKEDOWN_BROWSER=1 to require them (fail instead of skip), or 0 to skip.
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { findBrowserBuild } from '../../skill/shakedown/scripts/runtimes.mjs';

const executable = path => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };

export function browserSkip(skillDir = resolve('skill/shakedown')) {
  const mode = process.env.SHAKEDOWN_BROWSER;
  if (mode === '1') return false;
  if (mode === '0') return 'SHAKEDOWN_BROWSER=0';
  if (!executable(join(skillDir, 'node_modules/.bin/agent-browser'))) return 'skill dependencies are not installed (npm ci in skill/shakedown)';
  if (!findBrowserBuild(process.env.HOME || homedir())) return 'Chrome for Testing not found in ~/.agent-browser/browsers; run skill/shakedown/scripts/ab install';
  return false;
}
