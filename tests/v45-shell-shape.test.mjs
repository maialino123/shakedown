import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = p => readFileSync(resolve(root, p), 'utf8');
const references = {
  'browser-and-auth.md': 'skill/shakedown/references/browser-and-auth.md',
  'measurements.md': 'skill/shakedown/references/measurements.md',
  'design.md': 'skill/shakedown/references/design.md',
  'vision.md': 'skill/shakedown/references/vision.md',
  'planner.md': 'skill/shakedown/references/planner.md',
};
const sources = Object.fromEntries(Object.entries(references).map(([name, path]) => [name, read(path)]));
const browser = sources['browser-and-auth.md'];
const nonInteractiveGuide = read('site/src/content/docs/guides/non-interactive-runs.md');
const spans = text => [...text.matchAll(/`([^`]+)`/g)].map(m => m[1]);
const blocks = text => [...text.matchAll(/```[^\n]*\n([\s\S]*?)```/g)]
  .flatMap(m => m[1].split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#')));
const commands = text => [...spans(text), ...blocks(text)];
const inline = spans(browser);

test('every reference teaches single literal-path commands without shell composition', () => {
  for (const [name, text] of Object.entries(sources)) {
    assert.doesNotMatch(text, /AB=/, `${name}: no shell variable assignment`);
    assert.doesNotMatch(text, /"\$AB"/, `${name}: no wrapper variable expansion`);
    assert.doesNotMatch(text, /\$HOME/, `${name}: no shell variable for the profile home`);
    for (const code of commands(text)) {
      assert.doesNotMatch(code, /\$/, `${name}: no shell variable or substitution: ${code}`);
      assert.doesNotMatch(code, /&&/, `${name}: no command chain: ${code}`);
      assert.doesNotMatch(code, / \| /, `${name}: no pipeline: ${code}`);
      assert.doesNotMatch(code, / > /, `${name}: no output redirection: ${code}`);
      assert.doesNotMatch(code, / < /, `${name}: no input redirection: ${code}`);
      assert.doesNotMatch(code, /^\s*cd /, `${name}: no cd prefix: ${code}`);
      if (code.includes('scripts/ab')) assert.match(code, /<[a-z-]*skill-dir>\/scripts\/ab/, `${name}: wrapper needs its literal path: ${code}`);
    }
  }
});

test('browser reference states the non-interactive reason and evidence path', () => {
  assert.match(browser, /literal path/i);
  assert.match(browser, /one command per shell call/);
  assert.match(browser, /non-interactive runtimes[^.]*reject[^.]*without per-command approval/i);
  assert.match(browser, /`<active-skill-dir>\/scripts\/ab …`/);
  assert.match(browser, /screenshot <run>\/evidence\/<name>\.png/);
  for (const code of inline.filter(c => c.includes('scripts/ab'))) {
    assert.ok(code.startsWith('<active-skill-dir>/scripts/ab'), `wrapper call must use its literal path: ${code}`);
  }
});

test('profile creation is two separate calls with mode 0700', () => {
  const mkdir = '`mkdir -p <home>/.shakedown/profiles/<target-slug>`';
  const chmod = '`chmod 0700 <home>/.shakedown/profiles/<target-slug>`';
  assert.ok(browser.includes(mkdir), 'mkdir call with literal home path');
  assert.ok(browser.includes(chmod), 'chmod 0700 call with literal home path');
  assert.ok(browser.indexOf(mkdir) < browser.indexOf(chmod), 'mkdir before chmod');
  assert.match(browser, /two separate calls/);
  assert.ok(!inline.some(c => c.includes('mkdir') && c.includes('chmod')), 'mkdir and chmod must not share one call');
  assert.match(browser, /--headed/);
});

test('framework-bound controls are re-snapshotted and verified', () => {
  assert.match(browser, /re-snapshot to confirm the bound state changed/);
  assert.match(browser, /wrapper's `select`, `press` or `keyboard` commands/);
  assert.match(browser, /environment-tooling blocker/);
});

test('measurement references run probes as one literal-path node command', () => {
  for (const name of ['measurements.md', 'design.md']) {
    const text = sources[name];
    const probeLines = blocks(text).filter(line => line.includes('measure.mjs'));
    assert.ok(probeLines.length > 0, `${name}: probe command`);
    for (const line of probeLines) {
      assert.match(line, /^node "?<(?:absolute-)?skill-dir>\/scripts\/measure\.mjs"? /, `${name}: literal measure.mjs path: ${line}`);
      assert.match(line, /--session ["']?<[a-z-]+>["']? --out ["']?<[a-z-]+>/, `${name}: session and out: ${line}`);
    }
    assert.doesNotMatch(text, /eval --stdin/, `${name}: no stdin probe`);
  }
  assert.match(sources['vision.md'], /<active-skill-dir>\/scripts\/ab --session "<run-session>" screenshot "<run>\/screen\.png"/);
});

test('docs site documents the Claude Code allowlist for non-interactive runs', () => {
  assert.match(nonInteractiveGuide, /^## Non-interactive permissions$/m);
  assert.match(nonInteractiveGuide, /Bash\(<skill-dir>\/scripts\/ab:\*\)/);
  assert.match(nonInteractiveGuide, /Bash\(node <skill-dir>\/scripts\/\*\)/);
});
