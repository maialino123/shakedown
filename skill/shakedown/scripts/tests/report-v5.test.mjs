import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateReport } from '../validate-report.mjs';

const renderer = resolve('skill/shakedown/scripts/render-report.mjs');
const codify = resolve('skill/shakedown/scripts/codify.mjs');
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'tp-v5-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const viewport = {width:800, height:600}, checklist = [{id:'C1', description:'Check'}];
  const lock = {checklist, viewports:[viewport], accepted_at:'2026-11-30T12:00:00Z', accepted_by:'product owner via chat', budget_seconds:3600};
  const finding = {id:'F1', check_id:'C1', title:'Defect', certainty:'Confirmed', investigation_class:'confirmed defect', check_status:'failed', expected:{description:'Works', source:'requirements', quote:'Works'}, observed:'Broken', actions:['Open'], revision:'abc', url:'http://localhost', state:'ready', viewport, evidence:['screen image.png'], quantitative:false, measurements:[]};
  const report = {schema_version:5, run_id:'v5', operation:'explore', context:'context.json', revision:'abc', target_kind:'app', environment:'local', identity:'tester', auth:{mode:'human-profile', auth_in_scope:false, environment_class:'local', note:'Local tester'}, checklist, viewports:[viewport], coverage:[{check_id:'C1', viewport, status:'failed', evidence:['screen image.png']}], status:'failed', findings:[finding], added_exploration:[{description:'Observed | issue', url:'http://localhost/a', viewport, state:'ready', evidence:['screen image.png'], provenance:'unknown'}], budget:{budget_seconds:3600, lock_at:lock.accepted_at, stop_at:'2026-11-30T13:00:00Z', elapsed_seconds:3600, stop_reason:'complete'}, blockers:[], cleanup:'closed'};
  const saveLock = () => writeFileSync(join(dir, 'scope-lock.json'), JSON.stringify(lock));
  const saveReport = () => writeFileSync(join(dir, 'report.json'), JSON.stringify(report));
  writeFileSync(join(dir, 'context.json'), JSON.stringify({schema_version:4, head:'abc'}));
  writeFileSync(join(dir, 'screen image.png'), 'evidence');
  saveLock(); saveReport();
  return {dir, report, lock, saveLock, saveReport};
}

test('v5 validates observations, budget, timestamps and contained codify plan', t => {
  const {dir, report, lock, saveLock} = fixture(t);
  const valid = () => validateReport(report, dir);
  assert.deepEqual(valid(), []);
  const reject = (mutate, path) => {
    const saved = structuredClone(report);
    mutate(report);
    const errors = valid();
    assert.ok(errors.some(e => e.path === path), JSON.stringify(errors));
    for (const key of Object.keys(report)) delete report[key];
    Object.assign(report, saved);
  };
  reject(r => r.added_exploration[0].evidence = [], '/added_exploration/0/evidence');
  reject(r => r.added_exploration[0].evidence = ['../escape'], '/added_exploration/0/evidence/0');
  symlinkSync('/etc/passwd', join(dir, 'escape'));
  reject(r => r.added_exploration[0].evidence = ['escape'], '/added_exploration/0/evidence/0');
  reject(r => r.added_exploration[0].viewport = {width:1,height:1}, '/added_exploration/0/viewport');
  reject(r => delete r.budget, '/');
  reject(r => r.budget.lock_at = '2026-11-30T12:00:01Z', '/budget/lock_at');
  reject(r => r.budget.elapsed_seconds = 3597, '/budget/elapsed_seconds');
  reject(r => { r.budget.stop_at = '2026-11-30T12:13:32Z'; r.budget.elapsed_seconds = 812; r.budget.stop_reason = 'budget'; }, '/budget');
  reject(r => { r.budget.budget_seconds = 800; r.budget.stop_at = '2026-11-30T12:13:20Z'; r.budget.elapsed_seconds = 800; r.budget.stop_reason = 'budget'; }, '/budget/budget_seconds');
  reject(r => { r.budget.stop_at = '2026-11-30T12:53:58Z'; r.budget.elapsed_seconds = 3240; r.budget.stop_reason = 'budget'; }, '/budget');
  for (const value of ['2026-11-30T13:00:00+00:00', '2026-11-30T14:00:00+01:00', '2026-11-30T13:00:00.1234Z']) {
    const errors = validateReport({...report, budget:{...report.budget, stop_at:value}}, dir);
    assert.ok(errors.some(e => e.path === '/budget/stop_at' && e.message.includes('UTC')), JSON.stringify(errors));
  }
  reject(r => { r.coverage[0].status = 'untested'; r.coverage[0].evidence = []; r.status = 'untested'; r.findings = []; }, '/budget/stop_reason');
  reject(r => r.budget.stop_at = '2026-02-30T13:00:00Z', '/budget/stop_at');
  reject(r => r.codify_plan = '../outside', '/codify_plan');
  reject(r => r.codify_plan = 'missing.json', '/codify_plan');
  delete lock.accepted_at; saveLock();
  assert.ok(valid().some(e => e.path === '/budget/lock_at' && e.message.includes('accepted_at')));
  lock.accepted_at = report.budget.lock_at; saveLock();
  report.budget.elapsed_seconds = 3598; assert.deepEqual(valid(), []);
  report.budget.stop_reason = 'budget'; report.budget.elapsed_seconds = 3240; report.budget.stop_at = '2026-11-30T12:54:00Z'; assert.deepEqual(valid(), []);
  lock.budget_seconds = null; saveLock(); report.budget.budget_seconds = null;
  assert.ok(valid().some(e => e.path === '/budget'));
  report.budget.stop_reason = 'complete'; assert.deepEqual(valid(), []);
  lock.viewports = [null]; saveLock();
  assert.ok(valid().some(e => e.path === '/scope-lock'));
  lock.viewports = report.viewports; lock.budget_seconds = 3600;
  lock.accepted_at = '2026-11-30T12:00:00.123Z'; saveLock();
  report.budget = {budget_seconds:3600, lock_at:lock.accepted_at, stop_at:'2026-11-30T13:00:00.123Z', elapsed_seconds:3600, stop_reason:'complete'};
  assert.deepEqual(valid(), []);
});

test('v5 renders observations and budget and codifies eligible findings', t => {
  const {dir, report, saveReport} = fixture(t);
  const run = (script, args) => spawnSync(process.execPath, [script, ...args], {encoding:'utf8'});
  let result = run(renderer, ['--report',join(dir,'report.json'),'--out',join(dir,'report.md')]);
  assert.equal(result.status, 0, result.stderr);
  const markdown = readFileSync(join(dir,'report.md'), 'utf8');
  assert.ok(markdown.includes('## Added exploration\n\n| Description | URL | Viewport | State | Provenance | Evidence |\n| --- | --- | --- | --- | --- | --- |\n| Observed &#124; issue | http://localhost/a | 800×600 | ready | unknown | [screen image.png](screen%20image.png) |\n\nBudget: 3600 s | Elapsed: 3600 s | Stop reason: complete\n'), markdown);
  result = run(codify, ['--report',join(dir,'report.json'),'--artifacts',dir,'--out',join(dir,'codify-plan.json')]);
  assert.equal(result.status, 0, result.stderr);
  const plan = JSON.parse(readFileSync(join(dir,'codify-plan.json'), 'utf8'));
  assert.equal(plan.schema_version, 4);
  assert.equal(plan.eligible[0].id, 'F1');
  report.codify_plan = 'codify-plan.json'; saveReport();
  assert.deepEqual(validateReport(report, dir), []);
});

test('v5 observation cells escape Markdown and HTML and encode evidence targets', t => {
  const {dir, report, saveReport} = fixture(t);
  const name = 'a[b]|<tag>&(x)\r\n.png';
  writeFileSync(join(dir, name), 'evidence');
  Object.assign(report.added_exploration[0], {description:'a\\[b]|<tag>&\r\nnext', url:'https://example.test/[x]|<tag>\\\r\n', state:'[ready]|<tag>\\\r\n', evidence:[name]});
  saveReport();
  const result = spawnSync(process.execPath, [renderer, '--report',join(dir,'report.json'),'--out',join(dir,'report.md')], {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
  const markdown = readFileSync(join(dir,'report.md'), 'utf8');
  assert.ok(markdown.includes('| a&#92;&#91;b&#93;&#124;&lt;tag&gt;&amp;<br>next | https://example.test/&#91;x&#93;&#124;&lt;tag&gt;&#92;<br> | 800×600 | &#91;ready&#93;&#124;&lt;tag&gt;&#92;<br> | unknown | [a&#91;b&#93;&#124;&lt;tag&gt;&amp;(x)<br>.png](a%5Bb%5D%7C%3Ctag%3E%26%28x%29%0D%0A.png) |'), markdown);
});

test('trace mode closes accepted scenarios and retained probe hits without manufacturing completion', t => {
  const {dir, report, lock, saveLock, saveReport} = fixture(t);
  const candidate = {id:'S1', dimension:'timing', classification:'new', surface:'form', trigger_precondition:'submit', expected_outcome:'saved', authority:{source:'spec',quote:'saved'}, severity:'High', main_verdict:'accepted', reason:'accepted'};
  writeFileSync(join(dir, 'scenarios.json'), JSON.stringify({schema_version:1, mode:'one-shot', candidates:[candidate], iterations:[], coverage:[{dimension:'timing',Critical:0,High:1,Medium:0,Low:0}], budget:{iterations:0,consecutive_zero_new:0,kept_count:1,bound:25}}));
  lock.trace_version = 1; saveLock();
  const errors = () => validateReport(report, dir);
  assert.ok(errors().some(e => e.message.includes('has no mapped check')));
  lock.checklist[0].scenario_ids = ['S1']; saveLock();
  assert.ok(errors().some(e => e.message.includes('trace mode requires probe_reviews')));
  report.probe_reviews = [];
  assert.deepEqual(errors(), []);
  const empty = () => ({count:0, items:[]});
  const probe = {schema:1,url:'http://localhost/a',viewport:report.viewports[0],capturedAt:'2026-11-30T12:30:00Z',brokenImages:empty(),overflow:{count:3,items:[{selector:'#one'},{selector:'#two'}]},overlaps:empty(),suspectText:empty(),a11y:{violations:[]},pageErrors:[]};
  mkdirSync(join(dir, 'evidence'));
  writeFileSync(join(dir, 'evidence/probe-home.json'), JSON.stringify(probe));
  assert.ok(errors().some(e => e.message.includes('unreviewed retained hit')));
  report.probe_reviews = [{probe:'evidence/probe-home.json',category:'overflow',items:[0,1],count:2,disposition:'unverified',reason:'Not reproducible'}];
  assert.deepEqual(errors(), []);
  // Measurement envelopes and design probes share the probe- prefix but are not screen probes.
  writeFileSync(join(dir, 'probe-response.json'), JSON.stringify({probe:'horizontal-overflow', result:{overflow:false}}));
  mkdirSync(join(dir, 'design'));
  writeFileSync(join(dir, 'design/probe-hero.json'), JSON.stringify({schema:'design-properties', elements:[]}));
  assert.deepEqual(errors(), []);
  writeFileSync(join(dir, 'evidence/probe-broken.json'), '{');
  assert.ok(errors().some(e => e.message.includes('invalid or unsafe probe evidence/probe-broken.json')));
  rmSync(join(dir, 'evidence/probe-broken.json'));
  report.probe_reviews[0].finding_id = 'F1';
  assert.ok(errors().some(e => e.message.includes('only a confirmed review')));
  delete report.probe_reviews[0].finding_id;
  report.probe_reviews[0].count = 3;
  assert.ok(errors().some(e => e.path.endsWith('/count')));
  report.probe_reviews[0].count = 2;
  report.probe_reviews[0].reason = ' ';
  assert.ok(errors().some(e => e.path.endsWith('/reason')));
  report.probe_reviews[0] = {probe:'evidence/probe-home.json',category:'overflow',items:[0,1],count:2,disposition:'confirmed',observation_index:0,evidence:['screen image.png']};
  assert.ok(errors().some(e => e.message.includes('confirmation requires')));
  report.added_exploration[0].evidence.push('evidence/probe-home.json');
  assert.deepEqual(errors(), []);
  report.probe_reviews[0].finding_id = 'F1';
  assert.ok(errors().some(e => e.message.includes('exactly one matching')));
  delete report.probe_reviews[0].finding_id;
  writeFileSync(join(dir, 'empty.png'), '');
  report.probe_reviews[0].evidence = ['empty.png'];
  report.added_exploration[0].evidence.push('empty.png');
  assert.ok(errors().some(e => e.message.includes('confirmation requires')));
  writeFileSync(join(dir, 'other.json'), JSON.stringify({...probe, overflow:empty()}));
  report.probe_reviews[0].evidence = ['other.json'];
  report.added_exploration[0].evidence.push('other.json');
  assert.ok(errors().some(e => e.message.includes('confirmation requires')));
  report.probe_reviews[0].evidence = ['screen image.png'];
  report.added_exploration[0].viewport = {width:1,height:1};
  assert.ok(errors().some(e => e.message.includes('confirmation requires')));
  report.added_exploration[0].viewport = report.viewports[0];
  report.coverage[0].evidence = ['evidence/probe-home.json'];
  assert.ok(errors().some(e => e.message.includes('nonempty non-probe')));
  report.coverage[0].evidence = ['screen image.png'];
  lock.scenario_exclusions = [{scenario_id:'S1',reason:'Other role excluded before lock'}]; saveLock();
  assert.deepEqual(errors(), []);
  // An exclusion explains a dropped branch; it cannot replace the last mapped check.
  delete lock.checklist[0].scenario_ids; saveLock();
  assert.ok(errors().some(e => e.message.includes('has no mapped check')));
  lock.checklist[0].scenario_ids = ['S1'];
  lock.scenario_exclusions[0].reason = ' '; saveLock();
  assert.ok(errors().some(e => e.path.includes('scenario_exclusions')));
  lock.scenario_exclusions[0].reason = 'Out of scope'; saveLock();
  saveReport();
  const cli = resolve('skill/shakedown/scripts/validate-report.mjs');
  const strict = () => spawnSync(process.execPath, [cli,'--report',join(dir,'report.json'),'--artifacts',dir,'--require-trace'], {encoding:'utf8'});
  assert.equal(strict().status, 0, strict().stderr);
  // Probe reviews belong to trace runs; archives without a trace lock cannot carry unchecked links.
  delete lock.trace_version; saveLock();
  assert.ok(errors().some(e => e.message.includes('requires a trace_version 1 scope lock')));
  delete report.probe_reviews; saveReport();
  assert.equal(spawnSync(process.execPath, [cli,'--report',join(dir,'report.json'),'--artifacts',dir]).status, 0);
  assert.notEqual(strict().status, 0);
  // Strict new-run validation also requires report schema 5.
  lock.trace_version = 1; saveLock();
  Object.assign(report, {schema_version:4, added_exploration:[], probe_reviews:[{probe:'evidence/probe-home.json',category:'overflow',items:[0,1],count:2,disposition:'unverified',reason:'Not reproducible'}]});
  delete report.budget; saveReport();
  assert.deepEqual(errors(), []);
  const v4 = strict();
  assert.notEqual(v4.status, 0);
  assert.match(v4.stderr, /schema_version 5/);
});

test('draft lock check catches the structural errors report validation would raise after acceptance', t => {
  const {dir, lock, saveLock} = fixture(t);
  const candidate = {id:'S1', dimension:'timing', classification:'new', surface:'form', trigger_precondition:'submit', expected_outcome:'saved', authority:{source:'spec',quote:'saved'}, severity:'High', main_verdict:'accepted', reason:'accepted'};
  writeFileSync(join(dir, 'scenarios.json'), JSON.stringify({schema_version:1, mode:'one-shot', candidates:[candidate], iterations:[], coverage:[{dimension:'timing',Critical:0,High:1,Medium:0,Low:0}], budget:{iterations:0,consecutive_zero_new:0,kept_count:1,bound:25}}));
  delete lock.accepted_at; lock.trace_version = 1;
  lock.checklist = [{id:'C1', description:'Check', scenario_ids:['S1']}, {id:'C2', description:'Other', scenario_ids:[]}];
  saveLock();
  const cli = resolve('skill/shakedown/scripts/validate-report.mjs');
  const check = (file = join(dir, 'scope-lock.json')) => spawnSync(process.execPath, [cli, '--lock', file, '--artifacts', dir], {encoding:'utf8'});
  // The 4.8.0 failure mode: an empty scenario_ids array the tester's report validation rejected after acceptance.
  let result = check();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /checklist\/1\/scenario_ids/);
  delete lock.checklist[1].scenario_ids;
  lock.checklist[0].scenario_ids = [];
  saveLock();
  result = check();
  assert.match(result.stderr, /accepted scenario S1 has no mapped check/);
  lock.checklist[0].scenario_ids = ['S1'];
  lock.viewports.push({...lock.viewports[0]});
  delete lock.budget_seconds;
  saveLock();
  result = check();
  assert.match(result.stderr, /viewports\/1/);
  assert.match(result.stderr, /budget_seconds/);
  lock.viewports.pop(); lock.budget_seconds = 2400; saveLock();
  result = check();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /lock valid/);
  // A lock outside the run cannot be checked against the run's scenarios.
  const outside = mkdtempSync(join(tmpdir(), 'tp-lock-out-'));
  t.after(() => rmSync(outside, {recursive:true, force:true}));
  writeFileSync(join(outside, 'scope-lock.json'), JSON.stringify(lock));
  assert.match(check(join(outside, 'scope-lock.json')).stderr, /inside the run/);
});

test('a trace report stays valid from tester handback through each verifier verdict', t => {
  const {dir, report, lock, saveLock, saveReport} = fixture(t);
  const candidate = {id:'S1', dimension:'timing', classification:'new', surface:'form', trigger_precondition:'submit', expected_outcome:'saved', authority:{source:'spec',quote:'saved'}, severity:'High', main_verdict:'accepted', reason:'accepted'};
  writeFileSync(join(dir, 'scenarios.json'), JSON.stringify({schema_version:1, mode:'one-shot', candidates:[candidate], iterations:[], coverage:[{dimension:'timing',Critical:0,High:1,Medium:0,Low:0}], budget:{iterations:0,consecutive_zero_new:0,kept_count:1,bound:25}}));
  lock.trace_version = 1; lock.checklist[0].scenario_ids = ['S1']; saveLock();
  const empty = () => ({count:0, items:[]});
  mkdirSync(join(dir, 'evidence'));
  writeFileSync(join(dir, 'evidence/probe-home.json'), JSON.stringify({schema:1,url:report.findings[0].url,viewport:report.viewports[0],capturedAt:'2026-11-30T12:30:00Z',brokenImages:{count:1,items:[{src:'logo.png'}]},overflow:empty(),overlaps:empty(),suspectText:empty(),a11y:{violations:[]},pageErrors:[]}));
  writeFileSync(join(dir, 'e.txt'), 'observed state');
  const finding = report.findings[0];
  finding.evidence = ['screen image.png', 'evidence/probe-home.json', 'e.txt'];
  report.probe_reviews = [{probe:'evidence/probe-home.json',category:'brokenImages',items:[0],count:1,disposition:'confirmed',finding_id:'F1',evidence:['screen image.png']}];
  report.delegation = {tester:{requested_model:null,effective_model:null,agent:null,mechanism:'main',note:'main fallback'}};
  const cli = resolve('skill/shakedown/scripts/validate-report.mjs');
  const strict = () => { saveReport(); return spawnSync(process.execPath, [cli,'--report',join(dir,'report.json'),'--artifacts',dir,'--require-trace'], {encoding:'utf8'}); };
  const render = () => { const r = spawnSync(process.execPath, [renderer,'--report',join(dir,'report.json'),'--out',join(dir,'report.md')], {encoding:'utf8'}); assert.equal(r.status, 0, r.stderr); return readFileSync(join(dir,'report.md'), 'utf8'); };
  assert.equal(strict().status, 0, strict().stderr); // tester handback: no verification yet
  let markdown = render();
  assert.ok(markdown.includes('## Delegation') && !markdown.includes('## Verification'), markdown);
  assert.ok(markdown.includes('| confirmed | F1 |'), markdown);
  const verifier = {preset:'economy',tier:'strong',requested_model:null,effective_model:null,agent:null,mechanism:'main',note:'self-verified (no independent verifier)'};
  report.verification = {verifier, results:[{finding_id:'F1',verdict:'upheld',reason:'Broken logo reproduced',evidence_refs:['e.txt']}]};
  assert.equal(strict().status, 0, strict().stderr);
  markdown = render();
  for (const section of ['## Screen probe review', '## Delegation', '## Verification']) assert.ok(markdown.includes(section), section);
  assert.ok(markdown.includes('| confirmed | F1 |'), markdown);
  for (const verdict of ['downgrade-to-Suspected', 'rejected']) {
    Object.assign(finding, {certainty:'Suspected', investigation_class:'semantic hypothesis'});
    report.verification.results[0] = {finding_id:'F1', verdict, reason:'Logo intentionally lazy-loaded', evidence_refs:['e.txt']};
    report.probe_reviews[0] = {probe:'evidence/probe-home.json',category:'brokenImages',items:[0],count:1,disposition:'confirmed',finding_id:'F1',evidence:['screen image.png']};
    assert.ok(validateReport(report, dir).some(e => e.path === '/probe_reviews/0'), `${verdict} must invalidate a still-confirmed review`);
    report.probe_reviews[0] = {probe:'evidence/probe-home.json',category:'brokenImages',items:[0],count:1,disposition:verdict === 'rejected' ? 'dismissed' : 'unverified',reason:`Verifier ${verdict} for F1`,evidence:['screen image.png']};
    assert.equal(strict().status, 0, strict().stderr);
    markdown = render();
    assert.ok(markdown.includes(`| ${verdict === 'rejected' ? 'dismissed' : 'unverified'} | — |`), markdown);
  }
});

test('trace locks record who accepted the scope once acceptance is written', t => {
  const {dir, report, lock, saveLock, saveReport} = fixture(t);
  const cli = resolve('skill/shakedown/scripts/validate-report.mjs');
  lock.trace_version = 1; report.probe_reviews = []; saveLock(); saveReport();
  const strict = () => spawnSync(process.execPath, [cli,'--report',join(dir,'report.json'),'--artifacts',dir,'--require-trace'], {encoding:'utf8'});
  const draft = () => spawnSync(process.execPath, [cli,'--lock',join(dir,'scope-lock.json'),'--artifacts',dir], {encoding:'utf8'});
  assert.equal(strict().status, 0, strict().stderr);
  assert.equal(draft().status, 0, draft().stderr);
  for (const value of [undefined, null, '', '  ']) {
    if (value === undefined) delete lock.accepted_by; else lock.accepted_by = value;
    saveLock();
    for (const result of [strict(), draft()]) {
      assert.equal(result.status, 1, `accepted_by ${JSON.stringify(value)}`);
      assert.match(result.stderr, /scope-lock\/accepted_by.*record who accepted the scope and how: form, chat or delivery brief/);
    }
  }
  // Archived reports without --require-trace keep validating.
  assert.deepEqual(validateReport(report, dir), []);
  // A draft awaiting acceptance carries neither field and passes the draft check.
  delete lock.accepted_at; delete lock.accepted_by; saveLock();
  assert.equal(draft().status, 0, draft().stderr);
});

test('one cause seen in several cells is one finding listing each cell and its evidence', t => {
  const {dir, report, lock, saveLock, saveReport} = fixture(t);
  const phone = {width:375, height:667};
  lock.viewports.push(phone); report.viewports.push(phone); saveLock();
  writeFileSync(join(dir, 'phone.png'), 'evidence');
  report.coverage.push({check_id:'C1', viewport:phone, status:'failed', evidence:['phone.png']});
  const finding = report.findings[0];
  finding.cells = [{check_id:'C1', state:'ready', viewport:report.viewports[0], evidence:['screen image.png']}, {check_id:'C1', state:'ready', viewport:phone, evidence:['phone.png']}];
  assert.deepEqual(validateReport(report, dir), []);
  saveReport();
  const result = spawnSync(process.execPath, [renderer,'--report',join(dir,'report.json'),'--out',join(dir,'report.md')], {encoding:'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.ok(readFileSync(join(dir,'report.md'), 'utf8').includes('- Seen at: C1 800×600 (ready): [screen image.png](screen%20image.png); C1 375×667 (ready): [phone.png](phone.png)\n'));
  const reject = (mutate, path) => {
    const saved = structuredClone(report);
    mutate(report);
    const errors = validateReport(report, dir);
    assert.ok(errors.some(e => e.path === path), JSON.stringify(errors));
    for (const key of Object.keys(report)) delete report[key];
    Object.assign(report, saved);
  };
  reject(r => { r.coverage[1].status = 'passed'; }, '/findings/0/cells/1');
  reject(r => { r.findings[0].cells[1].viewport = {width:1, height:1}; }, '/findings/0/cells/1');
  reject(r => { r.findings[0].cells[1].viewport = r.viewports[0]; }, '/findings/0/cells/1');
  reject(r => { r.findings[0].cells[0].state = 'empty'; }, '/findings/0/cells');
  reject(r => { r.findings[0].cells[1].evidence = []; }, '/findings/0/cells/1/evidence');
  reject(r => { r.findings[0].cells[1].evidence = ['missing.png']; }, '/findings/0/cells/1/evidence/0');
  reject(r => { r.findings[0].cells = [r.findings[0].cells[0]]; }, '/findings/0/cells');
  assert.deepEqual(validateReport(report, dir), []);
});
