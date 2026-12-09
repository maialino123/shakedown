import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import * as validator from '../validate-report.mjs';
import { prepareCodify } from '../codify.mjs';

const candidate = (id = 'S1') => ({ id, dimension: 'timing', classification: 'new', surface: 'form', trigger_precondition: 'submit', expected_outcome: 'saved', authority: { source: 'spec', quote: 'saved' }, severity: 'High', main_verdict: 'accepted', reason: 'verified' });
const iteration = (n, classification = 'new', dimension = 'timing', candidate_id = classification === 'new' || classification === 'variant' ? `S${n}` : null) => ({ n, dimension, strategy: 'dimension-walk', classification, candidate_id, reason: 'considered' });
const artifact = () => ({ schema_version: 1, mode: 'iterations', requested_iterations: 1, candidates: [candidate('S1')], iterations: [iteration(1)], coverage: [{ dimension: 'timing', Critical: 0, High: 1, Medium: 0, Low: 0 }], budget: { iterations: 1, consecutive_zero_new: 0, kept_count: 1, bound: 25 } });
function root(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tp-scenarios-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const save = (dir, value) => writeFileSync(join(dir, 'scenarios.json'), JSON.stringify(value));
const check = dir => validator.validateScenarios(dir);

test('scenario modes enforce deterministic iteration and stopping contracts', t => {
  const dir = root(t);
  assert.deepEqual(check(dir), []);
  const valid = artifact(); save(dir, valid); assert.deepEqual(check(dir), []);
  const one = artifact(); one.mode = 'one-shot'; delete one.requested_iterations; one.iterations = []; one.budget.iterations = 0; save(dir, one); assert.deepEqual(check(dir), []);
  const sat = artifact(); sat.mode = 'saturation'; delete sat.requested_iterations;
  sat.iterations.push(iteration(2, 'variant', 'timing', 'S2'), iteration(3, 'duplicate'));
  sat.candidates.push({ ...candidate('S2'), classification: 'variant' });
  sat.coverage[0].High = 2; sat.budget = { iterations: 3, consecutive_zero_new: 2, kept_count: 2, bound: 25 };
  save(dir, sat); assert.deepEqual(check(dir), []);
  const cases = [
    a => a.mode = 'unknown',
    a => a.requested_iterations = 0,
    a => a.requested_iterations = 26,
    a => a.requested_iterations = 2,
    a => a.budget.iterations = 2,
    a => a.budget.bound = 24,
    a => a.budget.kept_count = 0,
    a => a.budget.consecutive_zero_new = 1,
    a => a.iterations[0].n = 2,
    a => a.iterations[0].candidate_id = 'missing',
    a => a.iterations[0].classification = 'duplicate',
    a => a.iterations[0].dimension = 'authorization',
    a => a.candidates.push(candidate()),
    a => { a.mode = 'one-shot'; },
    a => { a.mode = 'saturation'; delete a.requested_iterations; },
  ];
  for (const mutate of cases) { const a = artifact(); mutate(a); save(dir, a); assert.ok(check(dir).length, JSON.stringify(a)); }
  const continued = structuredClone(sat); continued.iterations.push(iteration(4, 'new', 'authorization', 'S4')); continued.candidates.push({ ...candidate('S4'), dimension: 'authorization' }); continued.budget.iterations++; continued.budget.kept_count++; continued.budget.consecutive_zero_new = 0; save(dir, continued); assert.ok(check(dir).length);
  const rotated = artifact(); rotated.requested_iterations = 4; rotated.iterations = Array.from({ length: 4 }, (_, i) => iteration(i + 1, 'duplicate')); rotated.candidates = []; rotated.coverage = []; rotated.budget = { iterations: 4, consecutive_zero_new: 4, kept_count: 0, bound: 25 }; save(dir, rotated); assert.ok(check(dir).length);
  rotated.iterations[3].dimension = 'authorization'; save(dir, rotated); assert.deepEqual(check(dir), []);
  const bounded = structuredClone(rotated); bounded.mode = 'saturation'; delete bounded.requested_iterations; bounded.iterations = Array.from({ length: 25 }, (_, i) => iteration(i + 1, 'new', i % 2 ? 'timing' : 'authorization', `S${i+1}`)); bounded.candidates = bounded.iterations.map(x => ({ ...candidate(x.candidate_id), dimension: x.dimension, trigger_precondition: `trigger ${x.n}` })); bounded.coverage = [{ dimension: 'authorization', Critical: 0, High: 13, Medium: 0, Low: 0 }, { dimension: 'timing', Critical: 0, High: 12, Medium: 0, Low: 0 }]; bounded.budget = { iterations: 25, consecutive_zero_new: 0, kept_count: 25, bound: 25 }; save(dir, bounded); assert.deepEqual(check(dir), []);
});

test('coverage matches every retained candidate after main review', t => {
  const dir = root(t);
  for (const mutate of [
    a => { a.coverage[0].High = 2; },
    a => { a.coverage = []; },
    a => { a.coverage.push({ ...a.coverage[0] }); },
    a => { a.candidates[0].severity = 'Medium'; },
  ]) {
    const a = artifact(); mutate(a); save(dir, a);
    assert.ok(check(dir).some(e => e.path.startsWith('/scenarios/coverage')));
  }
});

test('scenario artifact rejects malformed shapes and preserves verdict rules', t => {
  const dir = root(t);
  const cases = [
    a => a.schema_version = 2, a => delete a.candidates, a => a.extra = true,
    a => a.candidates[0].extra = true, a => delete a.candidates[0].reason,
    a => a.candidates[0].id = ' ', a => a.candidates[0].reason = '',
    a => a.candidates[0].dimension = 'unknown', a => a.candidates[0].classification = 'old',
    a => a.candidates[0].severity = 'critical', a => a.candidates[0].main_verdict = 'pending',
    a => a.candidates[0].authority = null, a => a.candidates[0].authority.quote = '',
    a => a.candidates[0].authority.extra = 1, a => delete a.iterations,
    a => delete a.coverage, a => a.iterations[0].strategy = 'unknown',
    a => a.iterations[0].classification = 'unknown', a => delete a.budget.iterations,
    a => a.budget.extra = true, a => a.budget.iterations = 1.5,
    a => a.budget.consecutive_zero_new = -1, a => a.budget.kept_count = -1,
    a => { a.mode = 'one-shot'; delete a.requested_iterations; a.iterations = []; a.budget.iterations = 0; a.budget.consecutive_zero_new = 1; },
  ];
  for (const mutate of cases) {
    const a = artifact(); mutate(a); save(dir, a);
    assert.ok(check(dir).length, JSON.stringify(a));
    assert.ok(check(dir).every(e => e.path.startsWith('/scenarios') && typeof e.message === 'string'));
  }
  for (const verdict of ['excluded', 'question']) {
    const a = artifact(); a.candidates[0].main_verdict = verdict; a.candidates[0].authority = null;
    save(dir, a); assert.deepEqual(check(dir), []);
  }
});

test('unsafe and unreadable scenario paths are rejected', t => {
  const dir = root(t), path = join(dir, 'scenarios.json');
  writeFileSync(path, '{'); assert.ok(check(dir).length); rmSync(path);
  mkdirSync(path); assert.ok(check(dir).length); rmSync(path, { recursive: true });
  symlinkSync(join(dir, 'missing'), path); assert.ok(check(dir).length); rmSync(path);
  const outside = root(t); save(outside, artifact()); symlinkSync(join(outside, 'scenarios.json'), path);
  assert.ok(check(dir).length);
});

test('report callers preserve legacy output and reject malformed scenario artifacts', t => {
  const dir = root(t), viewport = { width: 375, height: 667 }, checklist = [{ id: 'C1', description: 'Check' }];
  const report = { schema_version: 4, run_id: 'run', operation: 'pr', context: 'context.json', revision: 'abc', target_kind: 'app', environment: 'local', identity: 'tester', checklist, viewports: [viewport], coverage: [{ check_id: 'C1', viewport, status: 'blocked', evidence: [] }], status: 'blocked', findings: [], added_exploration: [], blockers: ['login'], cleanup: 'closed', auth: { mode: 'real-flow', auth_in_scope: true, environment_class: 'local', note: 'Login' } };
  for (const [name, value] of [['context.json', { schema_version: 4, head: 'abc' }], ['scope-lock.json', { checklist, viewports: [viewport] }], ['report.json', report]]) writeFileSync(join(dir, name), JSON.stringify(value));
  const cli = () => spawnSync(process.execPath, [resolve('skill/shakedown/scripts/validate-report.mjs'), '--report', join(dir, 'report.json'), '--artifacts', dir], { encoding: 'utf8' });
  const render = () => spawnSync(process.execPath, [resolve('skill/shakedown/scripts/render-report.mjs'), '--report', join(dir, 'report.json'), '--out', join(dir, 'report.md')], { encoding: 'utf8' });
  const keys = Object.keys(report); assert.deepEqual(validator.validateReport(report, dir), []); assert.equal(cli().status, 0); assert.equal(render().status, 0); assert.match(readFileSync(join(dir, 'report.md'), 'utf8'), /0\s*\/\s*1/);
  const original = prepareCodify(report, dir);
  save(dir, artifact()); assert.deepEqual(validator.validateReport(report, dir), []); assert.equal(cli().status, 0); assert.equal(render().status, 0); assert.deepEqual(prepareCodify(report, dir), original); assert.deepEqual(Object.keys(report), keys);
  writeFileSync(join(dir, 'scenarios.json'), '{'); assert.ok(validator.validateReport(report, dir).some(e => e.path === '/scenarios')); assert.notEqual(cli().status, 0); assert.notEqual(render().status, 0); assert.throws(() => prepareCodify(report, dir), /scenarios/);
});
