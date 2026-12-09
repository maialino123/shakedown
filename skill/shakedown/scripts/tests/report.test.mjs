import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const validator=resolve('skill/shakedown/scripts/validate-report.mjs'), renderer=resolve('skill/shakedown/scripts/render-report.mjs');
test('report enforces lock, revision, evidence containment and honest rollup', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-report-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:375,height:667}, checklist=[{id:'C1',description:'Check login'}], lock={checklist,viewports:[viewport]};
 const report={schema_version:4,run_id:'run',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'blocked',evidence:[]}],status:'blocked',findings:[],added_exploration:[],blockers:['login'],cleanup:'closed'};
 report.auth={mode:'real-flow',auth_in_scope:true,environment_class:'local',note:'Human login'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify(lock)); writeFileSync(join(dir,'report.json'),JSON.stringify(report));
 const run=()=>spawnSync(process.execPath,[validator,'--report',join(dir,'report.json'),'--artifacts',dir],{encoding:'utf8'});
 const save=()=>writeFileSync(join(dir,'report.json'),JSON.stringify(report));
 assert.equal(run().status,0,run().stderr);
 let p=spawnSync(process.execPath,[renderer,'--report',join(dir,'report.json'),'--out',join(dir,'report.md')],{encoding:'utf8'}); assert.equal(p.status,0,p.stderr); const markdown=readFileSync(join(dir,'report.md'),'utf8'); assert.match(markdown,/0\s*\/\s*1/); assert.match(markdown,/Auth: real-flow \| Environment: local \| In scope: true \| Note: Human login/);
 writeFileSync(join(dir,'context.json'),'null'); assert.notEqual(run().status,0); writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'}));
 for(const mutate of [r=>r.revision='wrong',r=>r.coverage=[],r=>r.coverage.push({...r.coverage[0]}),r=>r.coverage[0].status='passed',r=>r.checklist=[],r=>r.status='untested',r=>r.coverage[0].evidence=['../outside'],r=>r.coverage[0].evidence=['auth.json'],r=>r.coverage[0].evidence=['missing.png']]) { const saved=structuredClone(report); mutate(report); save(); assert.notEqual(run().status,0,JSON.stringify(report)); Object.assign(report,saved); }
 writeFileSync(join(dir,'auth.json'),'secret'); symlinkSync('/etc/passwd',join(dir,'escape')); report.coverage[0].evidence=['escape']; save(); assert.notEqual(run().status,0);
});

test('findings keep certainty, class and status separate and require measured quantitative evidence', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-finding-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:800,height:600}, checklist=[{id:'C1',description:'Layout'}];
 const report={schema_version:4,run_id:'run',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'role',checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'failed',evidence:['screen.png']}],status:'failed',findings:[{id:'F1',check_id:'C1',title:'Overflow',certainty:'Confirmed',investigation_class:'confirmed defect',check_status:'failed',expected:{description:'Fits',source:'spec',quote:'Fits'},observed:'Overflow',actions:['Open'],revision:'abc',url:'http://localhost',state:'ready',viewport,evidence:['screen.png'],quantitative:true,measurements:['measure.json']}],added_exploration:[],blockers:[],cleanup:'closed'};
 report.auth={mode:'real-flow',auth_in_scope:true,environment_class:'local',note:'Login flow'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports:[viewport]})); writeFileSync(join(dir,'screen.png'),'synthetic'); writeFileSync(join(dir,'measure.json'),'{}');
 const run=()=>{writeFileSync(join(dir,'report.json'),JSON.stringify(report)); return spawnSync(process.execPath,[validator,'--report',join(dir,'report.json'),'--artifacts',dir],{encoding:'utf8'});};
 assert.equal(run().status,0);
 report.findings[0].expected.source=''; report.findings[0].expected.quote=''; report.findings[0].usability_invariant='Controls must remain reachable';
 const special='folder/a #?%[x](y).png'; mkdirSync(join(dir,'folder')); writeFileSync(join(dir,special),'evidence');
 report.findings[0].evidence=[special]; assert.equal(run().status,0);
 const rendered=spawnSync(process.execPath,[renderer,'--report',join(dir,'report.json'),'--out',join(dir,'report.md')],{encoding:'utf8'}); assert.equal(rendered.status,0,rendered.stderr);
 const markdown=readFileSync(join(dir,'report.md'),'utf8'); assert.match(markdown,/usability invariant: Controls must remain reachable/);
 assert.ok(markdown.includes('folder/a%20%23%3F%25%5Bx%5D%28y%29.png'));
 report.findings[0].expected.source='spec'; report.findings[0].expected.quote='Fits'; delete report.findings[0].usability_invariant;
 for(const [field,value] of [['certainty','failed'],['investigation_class','passed'],['check_status','Confirmed'],['measurements',[]],['revision','other']]) {
   const old=report.findings[0][field]; report.findings[0][field]=value; assert.notEqual(run().status,0,field); report.findings[0][field]=old;
 }
 report.findings[0].expected.source=''; report.findings[0].expected.quote=''; assert.notEqual(run().status,0);
});

test('mixed coverage rolls up failed before blocked, untested and passed', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-rollup-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewports=[{width:400,height:600},{width:800,height:600}], checklist=[{id:'A',description:'A'},{id:'B',description:'B'}];
 const coverage=[{check_id:'A',viewport:viewports[0],status:'passed',evidence:['e']},{check_id:'A',viewport:viewports[1],status:'blocked',evidence:[]},{check_id:'B',viewport:viewports[0],status:'untested',evidence:[]},{check_id:'B',viewport:viewports[1],status:'failed',evidence:['e']}];
 const report={schema_version:4,run_id:'r',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'role',checklist,viewports,coverage,status:'failed',findings:[],added_exploration:[],blockers:[],cleanup:'closed'};
 report.auth={mode:'human-profile',auth_in_scope:false,environment_class:'local',note:'Human login'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports})); writeFileSync(join(dir,'e'),'evidence');
 const run=()=>{writeFileSync(join(dir,'report.json'),JSON.stringify(report)); return spawnSync(process.execPath,[validator,'--report',join(dir,'report.json'),'--artifacts',dir],{encoding:'utf8'});};
 assert.equal(run().status,0); report.status='blocked'; assert.notEqual(run().status,0);
 report.coverage[3].status='passed'; report.status='blocked'; assert.equal(run().status,0);
});

test('authentication strategy enforces local-only bypass and mail-catcher boundaries', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-auth-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:800,height:600}, checklist=[{id:'C1',description:'Dashboard'}];
 const report={schema_version:4,run_id:'auth',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'existing-bypass',auth_in_scope:false,environment_class:'local',note:'Existing test-login endpoint'},checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'blocked',evidence:[]}],status:'blocked',findings:[],added_exploration:[],blockers:['setup'],cleanup:'closed'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports:[viewport]}));
 const run=()=>{writeFileSync(join(dir,'report.json'),JSON.stringify(report)); return spawnSync(process.execPath,[validator,'--report',join(dir,'report.json'),'--artifacts',dir],{encoding:'utf8'});};
 assert.equal(run().status,0,'local non-auth bypass must be valid');
 report.auth.auth_in_scope=true; let result=run(); assert.notEqual(result.status,0); assert.match(result.stderr,/existing bypass cannot test authentication/);
 report.auth.auth_in_scope=false;
 for(const environment of ['staging','production']) for(const mode of ['existing-bypass','mail-catcher']) {
   report.auth.environment_class=environment; report.auth.mode=mode; result=run(); assert.notEqual(result.status,0,`${environment} ${mode}`); assert.match(result.stderr,/local only/);
 }
 report.auth={mode:'mail-catcher',auth_in_scope:true,environment_class:'local',note:'Local OTP'}; assert.equal(run().status,0);
 report.auth={mode:'none',auth_in_scope:false,environment_class:'production',note:'Public page'}; assert.equal(run().status,0);
 report.auth.auth_in_scope=true; result=run(); assert.notEqual(result.status,0); assert.match(result.stderr,/unauthenticated scope/);
 delete report.auth; assert.notEqual(run().status,0,'auth is required');
});
