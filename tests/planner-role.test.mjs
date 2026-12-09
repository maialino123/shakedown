import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, path), 'utf8');

test('the planner role agent is strong tier and has no write tool', () => {
  const t = read('skill/shakedown/templates/agents/shakedown-planner.md');
  assert.match(t, /^name: shakedown-planner$/m);
  assert.match(t, /^tools: Read, Glob, Grep$/m);
  assert.match(t, /^tier: strong$/m);
  assert.doesNotMatch(t, /^tools:.*(Write|Edit|Bash)/m);
  assert.doesNotMatch(t, /WebSearch|WebFetch/);
  assert.match(t, /```json/);
  assert.match(t, /plan\.json/);
  assert.match(t, /^Status: DONE \| BLOCKED \| NEEDS_CONTEXT$/m);
  assert.match(read('skill/shakedown/agents/shakedown-planner.md'), /^model: opus$/m);
  const agy = read('agents/shakedown-planner.md');
  assert.match(agy, /^model: pro$/m);
  assert.doesNotMatch(agy, /write_file|edit_file|run_command/);
});

test('the planner is opt-in and the user still accepts the scope', () => {
  const skill = read('skill/shakedown/SKILL.md');
  for (const text of ['`--plan`', 'references/planner.md', 'validate-plan.mjs', 'render-plan.mjs', 'shakedown-planner',
    'Without `--plan`, neither operation loads the planner reference, starts a planner worker or creates a plan artifact.']) assert.ok(skill.includes(text), text);
  assert.ok(Buffer.byteLength(skill) < 24000, 'SKILL.md stays under the Antigravity preload limit');
  assert.ok(skill.split('\n').length <= 300);
  const pr = read('skill/shakedown/references/pr.md');
  assert.ok(pr.includes('`pr --plan` loads [planner](planner.md)'));
  assert.ok(pr.includes('For `pr` without `--plan` there is no planner reference load, worker, step or artifact'));
  const explore = read('skill/shakedown/references/explore.md');
  assert.ok(explore.includes('`explore --plan` loads [planner](planner.md)'));
  assert.ok(explore.includes('For `explore` without `--plan` there is no planner reference load, worker, step or artifact'));
  const planner = read('skill/shakedown/references/planner.md');
  for (const text of ['node <skill-dir>/scripts/validate-plan.mjs --plan <run>/plan.json', 'node <skill-dir>/scripts/render-plan.mjs --plan <run>/plan.json --out <run>/plan.md',
    '`requirement_sources`', '`readiness`', '`gaps`', '`proposed_checks`', '`deliberately_excluded`']) assert.ok(planner.includes(text), text);
  assert.match(planner, /only the user accepts the scope/i);
  assert.match(planner, /never `accepted_by`/);
  assert.match(planner, /writes no files/);
  assert.match(planner, /main writes `<run>\/plan\.json`/);
  // The planner has no clock, no shell and no web access: main must hand it what it cannot obtain.
  assert.match(planner, /current UTC time for `created_at`/);
  assert.match(planner, /`author` values/);
  assert.match(planner, /full text of each requirement source/);
  assert.match(planner, /relative to the run directory/);
  assert.ok(planner.split('\n').length <= 80);
  assert.ok(read('skill/shakedown/references/config.md').includes('shakedown-planner'));
  const ids = JSON.parse(read('skill/shakedown/evals/evals.json')).map(e => e.id);
  for (const id of ['planner-off', 'planner-pr', 'planner-explore', 'planner-no-acceptance']) assert.ok(ids.includes(id), id);
});
