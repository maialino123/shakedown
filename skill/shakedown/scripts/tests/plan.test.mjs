import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validatePlan } from '../validate-plan.mjs';
import { renderPlan } from '../render-plan.mjs';

function root(t) {
  const dir = mkdtempSync(join(tmpdir(), 'shakedown-plan-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const plan = () => ({
  schema_version: 1, operation: 'pr', target: 'PR 42', created_at: '2026-12-09T10:00:00Z',
  author: { agent: 'shakedown-planner', mechanism: 'role-agent' },
  requirement_sources: [{ id: 'R1', kind: 'pull-request', title: 'Cart quantity limit', citation: { location: 'https://github.com/example/shop/pull/42', quote: 'Quantity cannot exceed 10.' } }],
  readiness: {
    app: { status: 'reachable', url: 'http://localhost:3000/cart', evidence: 'evidence/preflight-cart.json' },
    auth: { proposed_mode: 'none', environment_class: 'local', auth_in_scope: false, note: 'The cart is public.' },
    data: { status: 'ready', needs_simulation: false, note: 'Seeded catalog.' }
  },
  gaps: [],
  proposed_checks: [{ id: 'P1', title: 'Quantity above 10 is rejected', expectation: 'Entering 11 shows the limit message.', type: 'requirement', requirement_ids: ['R1'], reason: 'The PR changes this validation.', priority: 'P1' }],
  deliberately_excluded: [{ subject: 'Checkout payment', reason: 'The PR does not touch it.' }]
});
const mutated = change => { const p = plan(); change(p); return p; };
const script = name => resolve(`skill/shakedown/scripts/${name}.mjs`);

test('a complete plan validates', () => {
  assert.deepEqual(validatePlan(plan()), []);
});

test('the schema requires citations, reasons, priorities and the exclusion list', () => {
  const cases = [
    p => delete p.requirement_sources[0].citation.quote,
    p => p.requirement_sources[0].citation.quote = '  ',
    p => delete p.proposed_checks[0].reason,
    p => p.proposed_checks[0].priority = 'high',
    p => delete p.deliberately_excluded,
    p => p.accepted_by = 'planner',
    p => p.schema_version = 2,
    p => p.created_at = '2026-12-09 10:00'
  ];
  for (const change of cases) assert.ok(validatePlan(mutated(change)).length >= 1, change.toString());
});

test('semantic rules keep the plan consistent', () => {
  const cases = [
    [p => p.proposed_checks.push({ ...p.proposed_checks[0] }), 'duplicate id'],
    [p => p.proposed_checks[0].requirement_ids = [], 'requirement check needs at least one requirement id'],
    [p => p.proposed_checks[0].type = 'observation', 'observation check must not cite requirement ids'],
    [p => p.proposed_checks[0].requirement_ids = ['R9'], 'unknown requirement id R9'],
    [p => p.gaps.push({ id: 'G1', area: 'data', description: 'x', question: null, blocks: ['P7'] }), 'unknown proposed check id P7'],
    [p => p.requirement_sources[0].citation.location = '/home/someone/spec.md', 'citation location must be relative or a URL'],
    [p => p.requirement_sources[0].citation.location = '~/spec.md', 'citation location must be relative or a URL'],
    [p => p.requirement_sources[0].citation.location = 'C:\\spec.md', 'citation location must be relative or a URL'],
    [p => p.requirement_sources[0].citation.location = 'file:///home/someone/spec.md', 'citation location must be relative or a URL'],
    [p => p.requirement_sources[0].citation.location = 'FILE:spec.md', 'citation location must be relative or a URL'],
    [p => p.readiness.app.evidence = '/home/someone/run/evidence/preflight.json', 'evidence must be relative to the run directory'],
    [p => p.readiness.app.evidence = '~/run/evidence/preflight.json', 'evidence must be relative to the run directory'],
    [p => p.readiness.app.evidence = 'C:\\run\\preflight.json', 'evidence must be relative to the run directory'],
    [p => p.readiness.app.evidence = 'file:///home/someone/preflight.json', 'evidence must be relative to the run directory'],
    [p => p.created_at = '2026-13-45T99:99:99Z', 'created_at must be a valid UTC date and time'],
    [p => p.created_at = '2026-02-30T10:00:00Z', 'created_at must be a valid UTC date and time'],
    [p => p.author = { agent: null, mechanism: 'generic-agent' }, 'author.agent must be null exactly when author.mechanism is main'],
    [p => p.author = { agent: null, mechanism: 'role-agent' }, 'author.agent must be null exactly when author.mechanism is main'],
    [p => p.author = { agent: 'shakedown-planner', mechanism: 'main' }, 'author.agent must be null exactly when author.mechanism is main']
  ];
  for (const [change, expected] of cases) {
    const errors = validatePlan(mutated(change));
    assert.ok(errors.some(e => e.message.includes(expected)), `${expected}: ${JSON.stringify(errors)}`);
  }
});

test('main as author, relative evidence and a valid leap day pass', () => {
  const p = mutated(p => {
    p.author = { agent: null, mechanism: 'main' };
    p.created_at = '2028-02-29T23:59:59.250Z';
    p.readiness.app.evidence = 'evidence/preflight-cart.json';
  });
  assert.deepEqual(validatePlan(p), []);
});

test('the author line names the mechanism that actually wrote the plan', () => {
  const byMain = renderPlan(mutated(p => p.author = { agent: null, mechanism: 'main' }));
  assert.match(byMain, /^Created: 2026-12-09T10:00:00Z \| Author: main$/m);
  assert.doesNotMatch(byMain, /main \(main\)/);
  assert.match(renderPlan(plan()), /^Created: 2026-12-09T10:00:00Z \| Author: shakedown-planner \(role-agent\)$/m);
  assert.match(renderPlan(mutated(p => p.author = { agent: 'general-purpose', mechanism: 'generic-agent' })), /^Created: 2026-12-09T10:00:00Z \| Author: general-purpose \(generic-agent\)$/m);
});

test('incomplete readiness is recorded, not forced into gaps', () => {
  const p = mutated(p => {
    p.readiness.app = { status: 'unknown', url: null, evidence: 'not preflighted' };
    p.readiness.auth.proposed_mode = 'undecided';
    p.readiness.data.status = 'partial';
    p.gaps = [];
  });
  assert.deepEqual(validatePlan(p), []);
});

test('the CLI accepts only a valid plan.json', t => {
  const dir = root(t);
  const file = join(dir, 'plan.json');
  const run = path => spawnSync(process.execPath, [script('validate-plan'), '--plan', path], { encoding: 'utf8' });
  writeFileSync(file, JSON.stringify(plan()));
  let result = run(file);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'plan valid');
  writeFileSync(file, JSON.stringify(mutated(p => p.proposed_checks[0].requirement_ids = [])));
  result = run(file);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requirement check needs at least one requirement id/);
  const other = join(dir, 'other.json');
  writeFileSync(other, JSON.stringify(plan()));
  assert.equal(run(other).status, 1);
});

test('plan.md renders every section in order', () => {
  const md = renderPlan(plan());
  const headings = ['# Shakedown plan: pr PR 42', '## Requirement sources', '## Readiness', '## What is missing', '## Proposed checks', '## Deliberately left out'];
  const positions = headings.map(h => md.indexOf(h));
  assert.ok(positions.every(p => p >= 0), JSON.stringify(positions));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.ok(md.includes('The user accepts the scope in the scope lock'));
  const missing = md.slice(md.indexOf('## What is missing'), md.indexOf('## Proposed checks'));
  assert.ok(missing.includes('- None'));
  assert.ok(md.includes('| R1 | pull-request | Cart quantity limit |'));
  assert.ok(md.endsWith('\n'));
});

test('proposed checks sort by priority and table cells are escaped', () => {
  const md = renderPlan(mutated(p => p.proposed_checks.unshift({ id: 'P2', title: 'Totals | tax', expectation: 'Line one\nline two', type: 'observation', requirement_ids: [], reason: 'Adjacent surface.', priority: 'P3' })));
  assert.ok(md.indexOf('| P1 | P1 |') >= 0);
  assert.ok(md.indexOf('| P1 | P1 |') < md.indexOf('| P2 | P3 |'));
  assert.ok(md.includes('Totals &#124; tax'));
  assert.ok(md.includes('Line one<br>line two'));
});

test('an empty exclusion list renders as None', () => {
  const md = renderPlan(mutated(p => p.deliberately_excluded = []));
  assert.ok(md.slice(md.indexOf('## Deliberately left out')).includes('- None'));
});

test('plan text cannot inject markdown or HTML', () => {
  const tricky = '[link](https://example.test) ![image](x) `code` <b>html</b> | next\nline';
  const p = mutated(p => {
    p.target = tricky;
    p.requirement_sources[0].title = tricky;
    p.requirement_sources[0].citation.quote = tricky;
    p.proposed_checks[0].reason = tricky;
    p.deliberately_excluded[0].subject = tricky;
    p.gaps.push({ id: 'G1', area: 'data', description: tricky, question: tricky, blocks: ['P1'] });
    p.readiness.app.evidence = tricky;
    p.readiness.auth.note = tricky;
    p.readiness.data.note = tricky;
    p.author.agent = tricky;
  });
  assert.deepEqual(validatePlan(p), []);
  const md = renderPlan(p);
  for (const escaped of ['&#91;link&#93;', '&#33;&#91;image&#93;', '&#96;code&#96;', '&lt;b&gt;html&lt;/b&gt;', '&#124;', '<br>']) assert.ok(md.includes(escaped), escaped);
  assert.ok(md.split('\n')[0].includes('&#91;link&#93;'));
  const section = (from, to) => md.slice(md.indexOf(from), md.indexOf(to));
  const author = md.split('\n').find(line => line.startsWith('Created: '));
  const readiness = section('## Readiness', '## What is missing'), gaps = section('## What is missing', '## Proposed checks');
  assert.ok(author.includes('&#91;link&#93;') && author.includes('&lt;b&gt;'), author);
  for (const row of ['| App |', '| Authentication |', '| Data and mocks |']) {
    const line = readiness.split('\n').find(l => l.startsWith(row));
    assert.ok(line.includes('&#91;link&#93;') && line.includes('&lt;b&gt;'), line);
  }
  const gapRow = gaps.split('\n').find(l => l.startsWith('| G1 |'));
  assert.equal(gapRow.split('&#91;link&#93;').length - 1, 2, gapRow);
  assert.equal(gapRow.split(' | ').length, 5, 'escaped pipes keep the gap row at five cells');
  assert.ok(!md.includes('<b>'));
  assert.ok(!md.includes('[link]('));
});

test('the CLI refuses an invalid plan and writes nothing', t => {
  const dir = root(t);
  const file = join(dir, 'plan.json'), out = join(dir, 'plan.md');
  const run = () => spawnSync(process.execPath, [script('render-plan'), '--plan', file, '--out', out], { encoding: 'utf8' });
  writeFileSync(file, JSON.stringify(mutated(p => p.proposed_checks[0].requirement_ids = [])));
  assert.equal(run().status, 1);
  assert.equal(existsSync(out), false);
  writeFileSync(file, JSON.stringify(plan()));
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(out, 'utf8'), renderPlan(plan()));
});
