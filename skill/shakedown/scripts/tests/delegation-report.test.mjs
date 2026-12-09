import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateReport } from '../validate-report.mjs';
const renderer=resolve('skill/shakedown/scripts/render-report.mjs');
test('optional delegation is validated, inert, and absent from reports that omit it',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tp-delegation-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:375,height:667},checklist=[{id:'C1',description:'Check'}];
 const report={schema_version:4,run_id:'run',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'none',auth_in_scope:false,environment_class:'local',note:'public'},checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'blocked',evidence:[]}],status:'blocked',findings:[],added_exploration:[],blockers:['setup'],cleanup:'closed'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports:[viewport]}));
 const render=script=>{writeFileSync(join(dir,'report.json'),JSON.stringify(report)); const result=spawnSync(process.execPath,[script,'--report',join(dir,'report.json'),'--out',join(dir,'report.md')],{encoding:'utf8'}); assert.equal(result.status,0,result.stderr); return readFileSync(join(dir,'report.md'),'utf8');};
 const plain=render(renderer); assert.doesNotMatch(plain,/## Delegation|## Verification/);
 const row={requested_model:'#19 @user GH-19 abcdef1234567890 https://example.com | `tick`\nnext',effective_model:null,agent:null,mechanism:'main',note:'model hint unsupported'};
 report.delegation={tester:row,scenario:{...row,requested_model:null}}; assert.deepEqual(validateReport(report,dir),[]);
 const output=render(renderer); assert.match(output,/## Delegation/); assert.ok(output.includes('``#19 @user GH-19 abcdef1234567890 https://example.com \\| `tick` next``')); assert.ok(output.includes('`main`'));
 report.delegation={tester:{...row,preset:'economy',tier:'standard'},scenario:{...row,preset:'economy',tier:'small'}};
 assert.deepEqual(validateReport(report,dir),[]); const withTiers=render(renderer); assert.match(withTiers,/\| Preset \| Tier \|/); assert.match(withTiers,/\| `economy` \| `small` \|/);
 for(const bad of [{preset:'invalid',tier:'small'},{preset:'economy',tier:'invalid'}]) { report.delegation={tester:{...row,...bad}}; assert.notDeepEqual(validateReport(report,dir),[]); }
 for(const value of [{},{other:row},{tester:{...row,note:'  '}},{tester:{...row,extra:1}},{tester:{...row,agent:3}}]){report.delegation=value;assert.notDeepEqual(validateReport(report,dir),[]);}
});

test('delegation metadata leaves codification eligibility unchanged',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tp-delegation-codify-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:800,height:600}, checklist=[{id:'C1',description:'Check'}];
 const finding={id:'F1',check_id:'C1',title:'Defect',certainty:'Confirmed',investigation_class:'confirmed defect',check_status:'failed',expected:{description:'Works',source:'requirements',quote:'Works'},observed:'Broken',actions:['Open'],revision:'abc',url:'http://localhost',state:'ready',viewport,evidence:['e.txt'],quantitative:false,measurements:[]};
 const report={schema_version:4,run_id:'r',operation:'explore',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'none',auth_in_scope:false,environment_class:'local',note:'public'},checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'failed',evidence:['e.txt']}],status:'failed',findings:[finding],added_exploration:[],blockers:[],cleanup:'closed'};
 for(const [name,value] of [['context.json',{schema_version:4,head:'abc'}],['scope-lock.json',{checklist,viewports:[viewport]}]]) writeFileSync(join(dir,name),JSON.stringify(value));writeFileSync(join(dir,'e.txt'),'evidence');
 const run=()=>{writeFileSync(join(dir,'report.json'),JSON.stringify(report));const result=spawnSync(process.execPath,[resolve('skill/shakedown/scripts/codify.mjs'),'--report',join(dir,'report.json'),'--artifacts',dir,'--out',join(dir,'codify-plan.json')],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);return JSON.parse(readFileSync(join(dir,'codify-plan.json')));};
 const before=run();report.delegation={tester:{requested_model:'preferred',effective_model:null,agent:null,mechanism:'main',note:'model hint unsupported'}};assert.deepEqual(run(),before);
});
