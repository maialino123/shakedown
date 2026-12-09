import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const script = resolve('skill/shakedown/scripts/domain-map.mjs');
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const env = { deployment: 'v1', backend: 'api1', flags: 'f1', data: 'd1', role: 'member', tenant: 't1' };
function git(repo, ...args) { const r = spawnSync('git', ['-C', repo, ...args]); assert.equal(r.status, 0, r.stderr.toString()); return r.stdout.toString().trim(); }
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tp-map-')), repo = join(dir, 'repo'); mkdirSync(join(repo, 'src/routes'), { recursive: true }); mkdirSync(join(repo, 'src/auth'), { recursive: true });
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(repo, '.gitignore'), '.vite/\n'); writeFileSync(join(repo, 'src/routes/login.js'), 'route'); writeFileSync(join(repo, 'src/auth/config.js'), 'auth'); writeFileSync(join(repo, 'package.json'), '{}');
  git(repo, 'init', '-q'); git(repo, 'config', 'user.email', 'test@example.invalid'); git(repo, 'config', 'user.name', 'Test'); git(repo, 'add', '.'); git(repo, 'commit', '-qm', 'initial');
  const head = git(repo, 'rev-parse', 'HEAD');
  const entry = { id: 'login', description: 'Login screen', kind: 'observed', citations: ['src/routes/login.js:1'], evidence: ['evidence/login.png'], context: 'local member', limitations: ['Only local'] };
  const map = { schema_version: 4, domain: 'auth', scope: 'login', created_at: '2026-11-27T00:00:00Z', head, relevant_files: Object.fromEntries(['src/routes/login.js', 'src/auth/config.js', 'package.json'].map(p => [p, sha(join(repo,p))])), discovery: [{ directory: 'src/routes', files: ['src/routes/login.js'] }, { directory: 'src/auth', files: ['src/auth/config.js'] }], environment: { ...env }, screens: [entry], routes: [], flows: [], roles: [], states: [] };
  const context = { schema_version: 4, repo, head, source_map_reuse: true }, environment = { ...env };
  function invoke(command = 'check') { for (const [name, value] of Object.entries({ map, context, environment })) writeFileSync(join(dir, `${name}.json`), JSON.stringify(value)); const args = command === 'check' ? ['check','--repo',repo,'--map',join(dir,'map.json'),'--context',join(dir,'context.json'),'--environment',join(dir,'environment.json')] : ['validate','--map',join(dir,'map.json')]; const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' }); return { ...r, json: r.status === 0 ? JSON.parse(r.stdout) : null }; }
  return { repo, map, context, environment, invoke };
}

test('unchanged source and environment reuse structure; ignored caches do not invalidate', t => { const f = setup(t); mkdirSync(join(f.repo,'.vite')); writeFileSync(join(f.repo,'.vite/cache'), 'new'); const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reusable, true); assert.equal(r.json.reuse_kind, 'full'); });
test('source revisions, dependencies and discovery membership invalidate', async t => {
  for (const [name, mutate] of Object.entries({ head: f => { writeFileSync(join(f.repo,'new'), 'x'); git(f.repo,'add','new'); git(f.repo,'commit','-qm','next'); f.context.head = git(f.repo,'rev-parse','HEAD'); }, edit: f => writeFileSync(join(f.repo,'src/auth/config.js'), 'changed'), delete: f => rmSync(join(f.repo,'package.json')), route: f => writeFileSync(join(f.repo,'src/routes/new.js'), 'new'), config: f => writeFileSync(join(f.repo,'package.json'), '{"routes":1}') })) await t.test(name, t => { const f = setup(t); mutate(f); const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reusable, false); });
});
test('root route discovery detects new route definitions and rejects file boundaries', t => {
  const f = setup(t);
  writeFileSync(join(f.repo, 'server.mjs'), 'server');
  f.map.discovery = [{ directory: '.', files: [...git(f.repo, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')].sort() }];
  const initial = f.invoke();
  assert.equal(initial.status, 0, initial.stderr);
  assert.equal(initial.json.reusable, true);
  writeFileSync(join(f.repo, 'new-route.mjs'), 'route');
  const changed = f.invoke();
  assert.equal(changed.status, 0, changed.stderr);
  assert.equal(changed.json.reusable, false);
  assert.ok(changed.json.reasons.includes('discovery membership changed: .'));
  f.map.discovery = [{ directory: 'server.mjs', files: ['server.mjs'] }];
  const incomplete = f.invoke();
  assert.equal(incomplete.status, 0, incomplete.stderr);
  assert.equal(incomplete.json.reusable, false);
  assert.ok(incomplete.json.reasons.includes('discovery directory unavailable: server.mjs'));
});
test('root discovery ignores Shakedown run artifacts and installed skill copies', t => {
  const f = setup(t);
  f.map.discovery = [{ directory: '.', files: [...git(f.repo, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n')].sort() }];
  for (const dir of ['artifacts/shakedown/run-1', '.agents/skills/shakedown']) { mkdirSync(join(f.repo, dir), { recursive: true }); writeFileSync(join(f.repo, dir, 'file.json'), '{}'); }
  const r = f.invoke();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.reusable, true, JSON.stringify(r.json.reasons));
});
test('root discovery ignores the selected QA artifact root without hiding source changes', t => {
  const f = setup(t);
  f.map.discovery = [{ directory: '.', files: git(f.repo, 'ls-files', '--cached', '--others', '--exclude-standard').split('\n').sort() }];
  f.context.artifacts = join(realpathSync(f.repo), 'qa');
  mkdirSync(join(f.repo, 'qa', 'run-1'), { recursive: true });
  writeFileSync(join(f.repo, 'qa', 'run-1', 'context.json'), '{}');
  assert.equal(f.invoke().json.reusable, true);
  writeFileSync(join(f.repo, 'new-route.mjs'), 'route');
  assert.equal(f.invoke().json.reusable, false);
});
test('changed environment identity invalidates and unknown identity downgrades', async t => {
  for (const key of Object.keys(env)) await t.test(key, t => { const f = setup(t); f.environment[key] = 'changed'; const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reusable, false); });
  await t.test('unknown', t => { const f = setup(t); f.environment.flags = null; const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reusable, true); assert.equal(r.json.reuse_kind, 'inferred-source-only'); });
  await t.test('missing label', t => { const f = setup(t); delete f.environment.backend; delete f.map.environment.data; const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reuse_kind, 'inferred-source-only'); });
});
test('invalid schema, missing observation evidence and saved verdicts are rejected', async t => {
  for (const [name, mutate] of Object.entries({ version: m => m.schema_version = 3, unlabeled: m => delete m.screens[0].kind, noEvidence: m => m.screens[0].evidence = [], inferred: m => { m.screens[0].kind = 'inferred'; m.screens[0].citations = []; }, verdict: m => m.screens[0].verdict = 'passed', passed: m => m.passed = true })) await t.test(name, t => { const f = setup(t); mutate(f.map); const r = f.invoke('validate'); assert.equal(r.status, 1, r.stderr); assert.match(r.stderr, /invalid|schema/i); });
});
test('non-git contexts cannot authorize source reuse', t => { const f = setup(t); f.context.head = null; f.context.source_map_reuse = false; const r = f.invoke(); assert.equal(r.status, 0, r.stderr); assert.equal(r.json.reusable, false); });
