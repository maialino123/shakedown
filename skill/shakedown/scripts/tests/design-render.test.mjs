import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

test('legacy output omits design table and validation happens before output', t=>{
 const dir=mkdtempSync(join(tmpdir(),'tp-render-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:390,height:844}, checklist=[{id:'A',description:'Check'}];
 const report={schema_version:4,run_id:'legacy',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'real-flow',auth_in_scope:false,environment_class:'local',note:'No auth'},checklist,viewports:[viewport],coverage:[{check_id:'A',viewport,status:'blocked',evidence:[]}],status:'blocked',findings:[],added_exploration:[],blockers:[],cleanup:'closed'};
 const put=(p,v)=>writeFileSync(join(dir,p),JSON.stringify(v)); put('context.json',{schema_version:4,head:'abc'}); put('scope-lock.json',{checklist,viewports:[viewport]}); put('report.json',report);
 const render=out=>spawnSync(process.execPath,[resolve('skill/shakedown/scripts/render-report.mjs'),'--report',join(dir,'report.json'),'--out',join(dir,out)],{encoding:'utf8'});
 assert.equal(render('report.md').status,0); assert.doesNotMatch(readFileSync(join(dir,'report.md'),'utf8'),/Design conformance/);
 report.status='passed'; put('report.json',report); assert.notEqual(render('invalid.md').status,0); assert.equal(existsSync(join(dir,'invalid.md')),false);
});
