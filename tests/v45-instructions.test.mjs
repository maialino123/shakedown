import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, 'skill/shakedown', path), 'utf8');
const probe = 'node <skill-dir>/scripts/screen-probe.mjs --session <name> --out <run>/evidence/probe-<screen>-<viewport>.json';

test('explore and pr teach v5 observations, the probe and the budget rule', () => {
  for (const name of ['references/explore.md', 'references/pr.md']) {
    const text = read(name);
    assert.ok(text.includes(probe), `${name}: literal screen-probe command`);
    assert.doesNotMatch(probe, /\$|&&| > | < /, 'probe command keeps the non-interactive shell shape');
    assert.match(text, /evidence-bearing `schema_version: 5` `added_exploration` observations/, `${name}: evidence-bearing observations`);
    assert.match(text, /an observation without retained evidence is not reported/, `${name}: no evidence, no observation`);
    assert.match(text, /once per viewport/, `${name}: one probe per captured viewport`);
    assert.match(text, /confirm each hit in the browser/, `${name}: probe hits are confirmed`);
    assert.match(text, /probe JSON as evidence/, `${name}: probe JSON is cited`);
    assert.match(text, /unconfirmed or intentional hits are not reported/, `${name}: no unconfirmed observations`);
    assert.match(text, /Observations reproduced by other means cite their own retained evidence/, `${name}: non-probe observations cite their own evidence`);
    assert.match(text, /`accepted_at` in UTC.*`budget_seconds` as the accepted number or `null`/, `${name}: lock records accepted time and budget`);
    assert.match(text, /`budget` is filled from that time as `lock_at`/, `${name}: budget starts at the lock`);
    assert.match(text, /`date -u \+%Y-%m-%dT%H:%M:%SZ` call at stop as `stop_at`/, `${name}: one date call at stop`);
    assert.match(text, /≥ 90% of the accepted budget/, `${name}: time stop needs 90%`);
    assert.match(text, /remaining cells are tested/, `${name}: early stops keep testing`);
    assert.match(text, /seek scope revision before actions outside the lock/i, `${name}: existing scope gate retained`);
  }
});

test('tester prompt writes schema 5 with a validated budget and probe-confirmed observations', () => {
  const text = read('references/tester-prompt.md');
  assert.ok(text.includes(probe), 'literal screen-probe command');
  assert.match(text, /once per viewport/);
  assert.match(text, /confirm each hit in the browser/);
  assert.match(text, /probe JSON as evidence/);
  assert.match(text, /unconfirmed or intentional hits are not reported/);
  assert.match(text, /Observations reproduced by other means cite their own retained evidence/);
  assert.match(text, /lock records `accepted_at` in UTC.*`budget_seconds` as the accepted number or `null`/);
  assert.match(text, /`schema_version: 5`/);
  assert.match(text, /`added_exploration` observations/);
  assert.match(text, /do not report an observation without retained evidence/);
  assert.match(text, /`accepted_at` as `lock_at`/);
  assert.match(text, /`date -u \+%Y-%m-%dT%H:%M:%SZ` call at stop as `stop_at`/);
  assert.match(text, /≥ 90% of `budget_seconds`/);
  assert.match(text, /`complete` requires no untested cell/);
  assert.doesNotMatch(text, /Additional exploration is separate/);
});

test('evidence reference documents the budget, observation objects, codify plan and v4 archives', () => {
  const text = read('references/evidence-report.md');
  for (const token of ['budget_seconds', 'lock_at', 'stop_at', 'elapsed_seconds', 'stop_reason', 'accepted_at', '90%', 'untested']) assert.ok(text.includes(token), token);
  assert.match(text, /scope lock records `accepted_at` and `budget_seconds`/);
  assert.match(text, /each probe-detected hit must be confirmed.*probe JSON as evidence; observations reproduced by other means cite their own retained evidence/);
  assert.match(text, /report schema version 5 for new runs/);
  assert.match(text, /\{description, url, viewport, state, evidence, provenance\}/);
  for (const provenance of ['regression', 'pre-existing', 'unknown']) assert.ok(text.includes(`\`${provenance}\``), provenance);
  assert.match(text, /`codify_plan`/);
  assert.match(text, /schema_version: 5` by default/);
  assert.match(text, /Schema version 4 reports remain valid indefinitely/);
});

test('the schema keeps both versions and requires a budget only in v5', () => {
  const schema = JSON.parse(read('references/report.schema.json'));
  assert.deepEqual(schema.properties.schema_version.enum, [4, 5]);
  const v5 = schema.allOf.find(branch => branch.if.properties.schema_version.const === 5);
  assert.ok(v5.then.required.includes('budget'));
  assert.ok(v5.then.properties.added_exploration.items.required.includes('evidence'));
});

test('SKILL.md points at the validated v5 budget and keeps v4 archives valid', () => {
  const skill = read('SKILL.md');
  assert.match(skill, /schema_version: 5` with a validated `budget`/);
  assert.match(skill, /v4 reports remain valid for archives/);
});

test('SKILL.md version is the newest changelog release', () => {
  const version = read('SKILL.md').match(/^  version: "([^"]+)"$/m)?.[1];
  const newest = readFileSync(resolve(root, 'CHANGELOG.md'), 'utf8').match(/^- (\d+\.\d+\.\d+):/m)?.[1];
  assert.ok(version);
  assert.equal(version, newest);
});

test('scope proposals cover viewports the design authority does not', () => {
  for (const name of ['references/pr.md', 'references/explore.md']) {
    const text = read(name);
    assert.match(text, /For each locked viewport the design authority does not cover, add structural expectations the tester can see there: connected lines and rails, aligned rows, labels neither clipped nor overlapping\. Otherwise record that viewport as observation-only in the lock and review every captured screen there for broken continuity\./, name);
    assert.match(text, /`accepted_by` naming who accepted the scope and how \(form, chat or delivery brief\)/, name);
  }
  assert.match(read('references/design.md'), /A viewport that no frame covers is outside the design authority/);
});

test('the evidence contract records acceptance and groups one cause into one finding', () => {
  const text = read('references/evidence-report.md');
  assert.match(text, /rejects a missing, null or blank `accepted_by`/);
  assert.match(text, /One cause seen at several viewports or states is one finding, not one finding per cell/);
  assert.match(text, /`\{check_id, state, viewport, evidence\}`/);
  assert.match(read('SKILL.md'), /`accepted_at` and `accepted_by`/);
});
