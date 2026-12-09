// Real-browser tests need the skill's local agent-browser and its pinned Chrome for Testing.
// They run automatically when both are present and skip otherwise, so CI without a browser
// stays green. Set SHAKEDOWN_BROWSER=1 to require them (fail instead of skip), or 0 to skip.
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const chromeBuild = 'chrome-158.0.8127.88';
const executables = [
  'chrome', 'chrome-linux64/chrome', 'chrome-win64/chrome.exe',
  'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
];
const executable = path => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } };

export function browserSkip(skillDir = resolve('skill/shakedown')) {
  const mode = process.env.SHAKEDOWN_BROWSER;
  if (mode === '1') return false;
  if (mode === '0') return 'SHAKEDOWN_BROWSER=0';
  if (!executable(join(skillDir, 'node_modules/.bin/agent-browser'))) return 'skill dependencies are not installed (npm ci in skill/shakedown)';
  const cache = join(process.env.HOME || homedir(), '.agent-browser/browsers', chromeBuild);
  if (!executables.some(name => executable(join(cache, name)))) return `Chrome for Testing ${chromeBuild} not found; run skill/shakedown/scripts/ab install`;
  return false;
}
