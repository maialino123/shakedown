import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { compareDesign } from '../design-compare.mjs';
import { PNG } from 'pngjs';
import { validateReport } from '../validate-report.mjs';

test('accepted design lock requires a design report', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-design-report-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:800,height:600}, checklist=[{id:'D1',description:'Design',kind:'design',state:'ready'}];
 const report={schema_version:4,run_id:'r',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'real-flow',auth_in_scope:false,environment_class:'local',note:'test'},checklist,viewports:[viewport],coverage:[{check_id:'D1',viewport,status:'blocked',evidence:[]}],status:'blocked',findings:[],added_exploration:[],blockers:[],cleanup:'closed'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'}));
 writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports:[viewport],design:{spec:'spec.json',tolerances:{},mapping:[]}}));
 assert.ok(validateReport(report,dir).some(e=>e.path==='/design'));
});

test('design evidence is joined and forged rows and mismatched inputs are rejected', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-design-report-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 mkdirSync(join(dir,'design/raw'),{recursive:true});
 const viewport={width:800,height:600}, checklist=[{id:'D1',description:'Design',kind:'design',state:'ready'}];
 const element={id:'a',node_id:'1:3',selector:'#a',role:'button',name:'A',size:{width:100,height:20},spacing:{gaps:[{peer:'b',axis:'x',value:10}]},unsupported:['spacing.padding','colors','typography','radius','copy'].map(property=>({property,reason:'not present'})),source:['design/raw/metadata.xml']};
 const peer={id:'b',node_id:'1:4',selector:'#b',role:'button',name:'B',unsupported:['size','spacing','colors','typography','radius','copy'].map(property=>({property,reason:'not present'})),source:['design/raw/metadata.xml']};
 const spec={schema_version:1,frames:[{id:'desktop',file_key:'k',node_id:'1:2',file_version:null,captured_at:'2026-11-30T00:00:00Z',source_url:'https://figma.com/',viewport,png:'design/frame.png',raw:['design/raw/metadata.xml'],elements:[element,peer]}]};
 const lock={checklist,viewports:[viewport],design:{spec:'design/spec.json',tolerances:{},mapping:[{check_id:'D1',state:'ready',viewport,frame_id:'desktop',url:'http://localhost/',elements:[{element_id:'a'}]}]}};
 const measurement={probe:'design-properties',check_id:'D1',state:'ready',frame_id:'desktop',element_id:'a',variant:null,mode:null,viewport,selector:'#a',url:'http://localhost/',actual:{units:'css px',rect:{x:0,y:0,width:100,height:20},gaps:[{peer:'b',axis:'x',selector:'#b',rect:{x:110,y:0,width:20,height:20},value:10}]},readiness:{status:'ready',fonts_loaded:true,layout_stable:true},context:{dpr:1,root_font_size:16,zoom:{browser:null},scroll:{x:0,y:0,containers:[]}},errors:[]};
 const rows=compareDesign(spec,[measurement],lock,{spec:'design/spec.json',measurementRefs:[{path:'design/measurement.json',pointer:''}]});
 const report={schema_version:4,run_id:'r',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'real-flow',auth_in_scope:false,environment_class:'local',note:'test'},checklist,viewports:[viewport],coverage:[{check_id:'D1',viewport,status:'blocked',evidence:['design/measurement.json']}],status:'blocked',findings:[],added_exploration:[],blockers:[],cleanup:'closed',design:{spec:'design/spec.json',rows}};
 const put=(path,value)=>writeFileSync(join(dir,path),typeof value==='string' ? value : JSON.stringify(value));
 put('context.json',{schema_version:4,head:'abc'}); put('scope-lock.json',lock); put('design/spec.json',spec); put('design/measurement.json',measurement); writeFileSync(join(dir,'design/frame.png'),PNG.sync.write(new PNG({width:1,height:1}))); put('design/raw/metadata.xml','<frame id=\"1:2\"/>');
 put('design/raw/manifest.json',{entries:[{path:'design/raw/metadata.xml',tool:'get_metadata',captured_at:'2026-11-30T00:00:00Z',sha256:createHash('sha256').update('<frame id=\"1:2\"/>').digest('hex')}]});
 assert.deepEqual(validateReport(report,dir),[]);
 const mismatchedSpec=structuredClone(spec); mismatchedSpec.frames[0].viewport={width:801,height:600}; put('design/spec.json',mismatchedSpec);
 assert.ok(validateReport(report,dir).some(e=>/viewport.*reason/i.test(e.message)));
 const acceptedLock=structuredClone(lock); acceptedLock.design.mapping[0].size_mismatch_reason='Frame width differs by design'; put('scope-lock.json',acceptedLock);
 assert.deepEqual(validateReport(report,dir),[]);
 put('design/spec.json',spec); put('scope-lock.json',lock);
 const failedMeasurement=structuredClone(measurement); failedMeasurement.actual.rect.width=110; failedMeasurement.actual.gaps[0].rect.x=120; put('design/measurement.json',failedMeasurement);
 const findingReport=structuredClone(report);
 findingReport.design.rows=compareDesign(spec,[failedMeasurement],lock,{spec:'design/spec.json',measurementRefs:[{path:'design/measurement.json',pointer:''}]});
 findingReport.coverage[0].status='failed'; findingReport.status='failed';
 const failedIndex=findingReport.design.rows.findIndex(r=>r.status==='failed');
 findingReport.findings=[{id:'F1',check_id:'D1',title:'Width mismatch',certainty:'Confirmed',investigation_class:'confirmed defect',check_status:'failed',expected:{description:'Expected width',source:'design/spec.json',quote:'width 100'},observed:'Width differs',actions:['Measure card'],revision:'abc',url:'http://localhost/',state:'ready',viewport,evidence:['design/frame.png'],quantitative:true,measurements:['design/measurement.json'],design_rows:[`/design/rows/${failedIndex}`]}];
 assert.deepEqual(validateReport(findingReport,dir),[]);
 const imageOnly=structuredClone(findingReport); imageOnly.findings[0].expected.source=''; imageOnly.findings[0].expected.quote=''; assert.ok(validateReport(imageOnly,dir).some(e=>/independent authority/.test(e.message)));
 const stale=structuredClone(findingReport); stale.findings[0].certainty='Suspected'; stale.findings[0].investigation_class='semantic hypothesis'; assert.ok(validateReport(stale,dir).some(e=>/designer question/.test(e.message))); stale.findings[0].designer_question='Is the design current?'; assert.deepEqual(validateReport(stale,dir),[]);
 const missingRow=structuredClone(findingReport); missingRow.findings[0].design_rows=['/design/rows/999']; assert.ok(validateReport(missingRow,dir).some(e=>/row citation/.test(e.message)));
 put('design/measurement.json',measurement);
 const manyLock=structuredClone(lock), manyReport=structuredClone(report);
 manyLock.checklist=[]; manyLock.design.mapping=[]; manyReport.checklist=[]; manyReport.coverage=[];
 const many=[];
 for(let i=0;i<11;i++) {
  const id=`D${i}`, check={id,description:'Design',kind:'design',state:'ready'};
  manyLock.checklist.push(check); manyReport.checklist.push(check);
  manyLock.design.mapping.push({...lock.design.mapping[0],check_id:id});
  manyReport.coverage.push({check_id:id,viewport,status:'blocked',evidence:[]});
  many.push({...structuredClone(measurement),check_id:id,actual:{unavailable:`failure ${i}`},readiness:{status:'blocked',reason:`failure ${i}`},errors:[{property:'*',reason:`failure ${i}`}]});
 }
 put('scope-lock.json',manyLock); put('design/measurements.json',many);
 manyReport.design.rows=compareDesign(spec,many,manyLock,{spec:'design/spec.json',measurements:'design/measurements.json'});
 assert.equal(manyReport.design.rows.length,11); assert.deepEqual(validateReport(manyReport,dir),[]);
 put('scope-lock.json',lock);
 const forged=structuredClone(report); forged.design.rows[0].status='passed'; assert.ok(validateReport(forged,dir).length);
 const omitted=structuredClone(report); omitted.design.rows.pop(); assert.ok(validateReport(omitted,dir).length);
 const escape=structuredClone(report); escape.design.rows[0].measurement_ref.path='../secret'; assert.ok(validateReport(escape,dir).length);
 put('design/measurement.json',{}); assert.ok(validateReport(report,dir).some(e=>/substantive/.test(e.message)));
 put('design/measurement.json',{...measurement,url:'http://localhost/other'}); assert.ok(validateReport(report,dir).some(e=>/identity/.test(e.message)));
 put('design/measurement.json',{...measurement,actual:{...measurement.actual,gaps:[{...measurement.actual.gaps[0],selector:'#wrong'}]}}); assert.ok(validateReport(report,dir).some(e=>/peer selector/.test(e.message)));
 put('design/measurement.json',{...measurement,actual:{...measurement.actual,gaps:[{...measurement.actual.gaps[0],value:11}]}}); assert.ok(validateReport(report,dir).some(e=>/gap inconsistent/.test(e.message)));
 for (const mutate of [s=>s.frames[0].png='../escape.png',s=>s.frames[0].raw=['../escape.xml'],s=>s.frames[0].elements[0].source=['../escape.xml']]) { const bad=structuredClone(spec); mutate(bad); put('design/spec.json',bad); assert.ok(validateReport(report,dir).length); }
 symlinkSync('/etc/passwd',join(dir,'design/escape.png'));
 const linked=structuredClone(spec); linked.frames[0].png='design/escape.png'; put('design/spec.json',linked); assert.ok(validateReport(report,dir).some(e=>/unsafe|escape/.test(e.message)));
 put('design/spec.json',spec);
 put('design/measurement.json',measurement); put('design/raw/metadata.xml','tampered'); assert.ok(validateReport(report,dir).some(e=>/hash/.test(e.message)));
});

test('acquisition failure requires blocked cells and a reasoned blocker artifact', t => {
 const dir=mkdtempSync(join(tmpdir(),'tp-design-blocker-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const viewport={width:800,height:600}, checklist=[{id:'D1',description:'Design',kind:'design',state:'ready'}];
 const report={schema_version:4,run_id:'r',operation:'pr',context:'context.json',revision:'abc',target_kind:'app',environment:'local',identity:'tester',auth:{mode:'real-flow',auth_in_scope:false,environment_class:'local',note:'test'},checklist,viewports:[viewport],coverage:[{check_id:'D1',viewport,status:'blocked',evidence:['blocker.json']}],status:'blocked',findings:[],added_exploration:[],blockers:['Figma MCP unavailable'],cleanup:'closed'};
 writeFileSync(join(dir,'context.json'),JSON.stringify({schema_version:4,head:'abc'})); writeFileSync(join(dir,'scope-lock.json'),JSON.stringify({checklist,viewports:[viewport]})); writeFileSync(join(dir,'blocker.json'),JSON.stringify({reason:'Figma MCP unavailable'}));
 assert.deepEqual(validateReport(report,dir),[]);
 writeFileSync(join(dir,'blocker.json'),'{}'); assert.ok(validateReport(report,dir).some(e=>/reason/.test(e.message)));
 report.coverage[0].status='passed'; report.status='passed'; assert.ok(validateReport(report,dir).some(e=>/must remain blocked/.test(e.message)));
});
