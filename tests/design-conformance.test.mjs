import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { startFixture } from '../fixture/server.mjs';
import { probeExpression } from '../skill/shakedown/scripts/measure.mjs';
import { compareDesign } from '../skill/shakedown/scripts/design-compare.mjs';
import { validateReport } from '../skill/shakedown/scripts/validate-report.mjs';
import { browserSkip } from './support/browser.mjs';

test('independent synthetic contract detects deviations and preserves clean and blocked cells', { skip: browserSkip() }, async t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-conformance-')); if (!process.env.SHAKEDOWN_KEEP_TMP) t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const fixture=await startFixture(), session=`tp-conformance-${randomUUID()}`, ab=resolve('skill/shakedown/scripts/ab');
 const cmd=(args,input)=>new Promise((ok,fail)=>{const p=spawn(ab,['--session',session,'--json',...args],{stdio:['pipe','pipe','pipe']}); let out='',err=''; p.stdout.on('data',d=>out+=d); p.stderr.on('data',d=>err+=d); p.on('error',fail); p.on('close',code=>{if(code) return fail(new Error(err||out)); try {const x=JSON.parse(out); if(!x.success) throw new Error(JSON.stringify(x)); ok(x);} catch(e){fail(e);}}); p.stdin.end(input);});
 const save=(p,x)=>writeFileSync(join(dir,p),JSON.stringify(x,null,2)+'\n');
 mkdirSync(join(dir,'design/raw'),{recursive:true}); cpSync('fixture/design/design-spec.json',join(dir,'design/design-spec.json')); cpSync('fixture/design/reference.png',join(dir,'design/reference.png')); cpSync('fixture/design/raw',join(dir,'design/raw'),{recursive:true});
 const spec=JSON.parse(readFileSync(join(dir,'design/design-spec.json'))), viewports=[{width:1280,height:800},{width:390,height:844}], checklist=[{id:'D',description:'Candidate',kind:'design',state:'ready'},{id:'C',description:'Control',kind:'design',state:'ready'},{id:'B',description:'Unavailable selector',kind:'design',state:'ready'},{id:'F',description:'Unavailable font',kind:'design',state:'ready'},{id:'U',description:'Unlinked frame',kind:'design',state:'ready'}], mapping=[], measurements=[];
 try {
  for (const path of ['/design/design-spec.json','/design/raw/authority.json','/design/reference.png']) assert.equal((await fetch(fixture.origin+path)).status,404);
  assert.equal((await fetch(fixture.origin+'/design/',{method:'POST'})).status,405);
  for(const viewport of viewports) {
   const frame_id=viewport.width===1280?'desktop':'mobile';
   await cmd(['set','viewport',String(viewport.width),String(viewport.height)]);
   for(const id of ['D','C','B','F','U']) {
    const url=fixture.origin+(id==='C'?'/design/clean.html':'/design/');
    mapping.push({check_id:id,state:'ready',viewport,frame_id:id==='U'?null:frame_id,url,elements:id==='U'?[]:[{element_id:'card'}]});
    if(id==='U') continue;
    await cmd(['open',url]);
    if(id==='D' || id==='C') await cmd(['screenshot',join(dir,`${id==='D'?'screen':'clean'}-${viewport.width}.png`)]);
    if(id==='B') await cmd(['eval','--stdin'],"document.querySelector('#card').remove()");
    if(id==='F') await cmd(['eval','--stdin'],"Object.defineProperty(document.fonts,'check',{configurable:true,value:()=>false})");
    const expression=probeExpression({probe:'design-properties',selector:'#card',checkId:id,state:'ready',frameId:frame_id,elementId:'card',designElement:{colors:['background-color'],gaps:[{peer:'action',axis:'y',selector:'#action'}]}});
    writeFileSync(join(dir,`design/probe-${id}-${viewport.width}.js`),expression);
    const wrapper=await cmd(['eval','--stdin'],expression); save(`design/probe-${id}-${viewport.width}.json`,wrapper); measurements.push(wrapper.data.result);
   }
  }
  const lock={checklist,viewports,design:{spec:'design/design-spec.json',tolerances:{size:1,spacing:1},mapping}}; save('scope-lock.json',lock); save('context.json',{schema_version:4,head:'synthetic-local'}); save('design/measurements.json',measurements);
  const rows=compareDesign(spec,measurements,lock,{spec:lock.design.spec,measurements:'design/measurements.json'}); save('design/rows.json',rows);
  for(const vp of viewports) {
   const r=rows.filter(x=>x.viewport.width===vp.width), failures=r.filter(x=>x.check_id==='D' && x.status==='failed').map(x=>x.property);
   const expectedFailures=['size.width','spacing.padding.left','spacing.gaps.action.y','colors.background-color','typography.size','copy',...['top_left','top_right','bottom_left','bottom_right'].flatMap(c=>['x','y'].map(axis=>`radius.${c}.${axis}`))];
   assert.deepEqual(failures.sort(),expectedFailures.sort(),`${vp.width} failed properties`);
   assert.ok(r.filter(x=>x.check_id==='C').every(x=>x.status==='passed'));
   assert.equal(r.find(x=>x.check_id==='D' && x.property==='size.height').status,'passed');
   assert.equal(r.find(x=>x.check_id==='D' && x.property==='spacing.padding.right').status,'passed');
   assert.ok(r.filter(x=>x.check_id==='B').every(x=>x.status==='blocked'));
   assert.ok(r.filter(x=>x.check_id==='F').every(x=>x.status==='blocked' && /font unavailable/.test(x.reason)));
   assert.equal(r.filter(x=>x.check_id==='B').length,1);
   assert.equal(r.filter(x=>x.check_id==='F').length,1);
   assert.equal(r.find(x=>x.check_id==='U').reason,'untested-by-design');
  }
  const coverage=checklist.flatMap(c=>viewports.map(viewport=>({check_id:c.id,viewport,status:{D:'failed',C:'passed',B:'blocked',F:'blocked',U:'untested'}[c.id],evidence:['D','C'].includes(c.id)?[`${c.id==='D'?'screen':'clean'}-${viewport.width}.png`]:[]})));
  const report={schema_version:4,run_id:'synthetic-local-flow',operation:'pr',context:'context.json',revision:'synthetic-local',target_kind:'app',environment:'local',identity:'synthetic fixture',auth:{mode:'real-flow',auth_in_scope:false,environment_class:'local',note:'No authentication'},checklist,viewports,coverage,status:'failed',findings:[],added_exploration:[],blockers:['Selector intentionally absent'],cleanup:'Owned browser closed',design:{spec:lock.design.spec,rows}}; save('report.json',report);
  assert.deepEqual(validateReport(report,dir),[]);
  const focusLock=structuredClone(lock), focusMeasurements=structuredClone(measurements), focusReport=structuredClone(report);
  focusLock.checklist.find(c=>c.id==='C').state='focus';
  for (const m of focusLock.design.mapping.filter(m=>m.check_id==='C')) m.state='focus';
  for (const m of focusMeasurements.filter(m=>m.check_id==='C')) { m.state='focus'; m.observed_state={...m.observed_state,focus:false}; }
  focusReport.checklist=focusLock.checklist;
  for (const pair of focusReport.coverage.filter(p=>p.check_id==='C')) { pair.status='blocked'; pair.evidence=[]; }
  focusReport.design.rows=compareDesign(spec,focusMeasurements,focusLock,{spec:focusLock.design.spec,measurements:'design/measurements.json'});
  assert.ok(focusReport.design.rows.filter(r=>r.check_id==='C').every(r=>r.status==='blocked' && /observed state/.test(r.reason)));
  save('scope-lock.json',focusLock); save('design/measurements.json',focusMeasurements);
  assert.deepEqual(validateReport(focusReport,dir),[]);
  save('scope-lock.json',lock); save('design/measurements.json',measurements);
  const forged=structuredClone(spec); forged.frames[0].source_url='https://www.figma.com/design/example'; save('design/design-spec.json',forged); assert.ok(validateReport(report,dir).some(e=>/synthetic provenance/.test(e.message))); save('design/design-spec.json',spec);
  const render=spawnSync(process.execPath,[resolve('skill/shakedown/scripts/render-report.mjs'),'--report',join(dir,'report.json'),'--out',join(dir,'report.md')],{encoding:'utf8'}); assert.equal(render.status,0,render.stderr);
  const md=readFileSync(join(dir,'report.md'),'utf8'); assert.match(md,/## Design conformance/); assert.match(md,/synthetic authored contract; not Figma MCP/); assert.match(md,/untested-by-design/); assert.match(md,/blocked/);
  if(process.env.SHAKEDOWN_KEEP_TMP) console.log(`LOCAL_FLOW=${dir}`);
  const specialDir=mkdtempSync(join(tmpdir(),'tp-render-literal-')); t.after(()=>rmSync(specialDir,{recursive:true,force:true})); cpSync(dir,specialDir,{recursive:true});
  const tricky='Long '.repeat(100)+'[link](https://example.test) ![image](x) `code` <b>html</b> | next\nline';
  const specialSpec=structuredClone(spec), specialMeasurements=structuredClone(measurements), specialReport=structuredClone(report);
  specialSpec.frames[0].elements[0].copy=tricky;
  for(const m of specialMeasurements) if(m.frame_id==='desktop' && ['C','D'].includes(m.check_id)) m.actual.copy=tricky;
  specialReport.design.rows=compareDesign(specialSpec,specialMeasurements,lock,{spec:lock.design.spec,measurements:'design/measurements.json'});
  writeFileSync(join(specialDir,'design/design-spec.json'),JSON.stringify(specialSpec)); writeFileSync(join(specialDir,'design/measurements.json'),JSON.stringify(specialMeasurements)); writeFileSync(join(specialDir,'report.json'),JSON.stringify(specialReport));
  const specialRender=spawnSync(process.execPath,[resolve('skill/shakedown/scripts/render-report.mjs'),'--report',join(specialDir,'report.json'),'--out',join(specialDir,'report.md')],{encoding:'utf8'}); assert.equal(specialRender.status,0,specialRender.stderr);
  const specialMd=readFileSync(join(specialDir,'report.md'),'utf8'); for(const escaped of ['&#91;link&#93;','&#33;&#91;image&#93;','&#96;code&#96;','&lt;b&gt;html&lt;/b&gt;','&#124;','<br>']) assert.ok(specialMd.includes(escaped),escaped);
 } finally { try {await cmd(['close']);} finally {await fixture.stop();} }
});
