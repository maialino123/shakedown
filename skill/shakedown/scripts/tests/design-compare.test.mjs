import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareDesign } from '../design-compare.mjs';

function data() {
 const viewport={width:1280,height:800};
 const radius=Object.fromEntries(['top_left','top_right','bottom_right','bottom_left'].map(c=>[c,{x:0,y:0}])), padding={top:0,right:0,bottom:0,left:0};
 const element={id:'title',node_id:'1:3',selector:'#title',role:'heading',name:'Title',size:{width:100,height:20},spacing:{padding,gaps:[]},radius,colors:[{property:'color',value:[1,2,3,0.5]}],typography:{family:'Inter, sans-serif',weight:400,size:16,line_height:24,letter_spacing:0},copy:'Hello',source:['raw.json']};
 const spec={schema_version:1,frames:[{id:'desktop',file_key:'key',node_id:'1:2',file_version:null,captured_at:'2026-11-30T00:00:00Z',source_url:'https://figma.com/',viewport,png:'frame.png',raw:['raw.json'],elements:[element]}]};
 const lock={design:{spec:'spec.json',tolerances:{},mapping:[{check_id:'C1',state:'ready',viewport,frame_id:'desktop',url:'http://localhost/?x=1#foo',elements:[{element_id:'title'}]}]}};
 const measurement={probe:'design-properties',check_id:'C1',state:'ready',frame_id:'desktop',element_id:'title',variant:null,mode:null,viewport,selector:'#title',url:'http://localhost/?x=1#foo',actual:{rect:{width:101,height:19},padding,radius,colors:[{property:'color',value:[1,2,3,0.5]}],typography:{family:'\"Inter\", sans-serif',weight:400,size:16,line_height:24,letter_spacing:0},copy:'Hello'},readiness:{status:'ready'},errors:[]};
 return {spec,lock,measurement};
}
test('compares boundaries, alpha, typography and copy without rounding',()=>{
 const {spec,lock,measurement}=data(); let rows=compareDesign(spec,[measurement],lock); assert.ok(rows.every(r=>r.status==='passed'));
 measurement.actual.rect.width=101.001; measurement.actual.rect.height=18.999; measurement.actual.colors[0].value[3]=0.4; measurement.actual.copy='hello';
 rows=compareDesign(spec,[measurement],lock); assert.deepEqual(rows.filter(r=>r.status==='failed').map(r=>r.property),['colors.color','copy','size.height','size.width']);
});
test('blocks unavailable properties and distinguishes absent frames',()=>{
 const {spec,lock,measurement}=data(); measurement.readiness={status:'blocked',reason:'fonts unavailable'};
 assert.ok(compareDesign(spec,[measurement],lock).every(r=>r.status==='blocked' && r.reason==='fonts unavailable'));
 lock.design.mapping[0].frame_id=null; lock.design.mapping[0].elements=[];
 const row=compareDesign(spec,[],lock)[0]; assert.equal(row.status,'untested'); assert.equal(row.reason,'untested-by-design');
 lock.design.mapping[0].frame_id='missing'; lock.design.mapping[0].elements=[{element_id:'title'}]; assert.throws(()=>compareDesign(spec,[],lock),/missing linked frame/);
});
test('rejects duplicate and wrong measurement identity and invalid tolerance',()=>{
 const {spec,lock,measurement}=data(); assert.throws(()=>compareDesign(spec,[measurement,measurement],lock),/duplicate measurement/);
 measurement.url='http://localhost/'; assert.throws(()=>compareDesign(spec,[measurement],lock),/identity mismatch/);
 lock.design.tolerances.size=-1; assert.throws(()=>compareDesign(spec,[],lock),/invalid tolerance/);
});

test('semantic order is stable while pointers follow retained input order',()=>{
 const {spec,lock,measurement}=data();
 const other=structuredClone(spec.frames[0]); other.id='mobile'; other.viewport={width:390,height:844}; spec.frames.push(other);
 const map=structuredClone(lock.design.mapping[0]); map.frame_id='mobile'; map.viewport=other.viewport; map.check_id='C2'; lock.design.mapping.push(map);
 const m=structuredClone(measurement); m.frame_id='mobile'; m.viewport=other.viewport; m.check_id='C2';
 const first=compareDesign(spec,[measurement,m],lock);
 spec.frames.reverse(); lock.design.mapping.reverse();
 const second=compareDesign(spec,[m,measurement],lock);
 const semantic=r=>r.map(({spec_ref,measurement_ref,...rest})=>rest);
 assert.deepEqual(semantic(first),semantic(second));
 for (const row of second) {
  const pointer=(root,p)=>p.split('/').slice(1).reduce((v,k)=>v[k.replaceAll('~1','/').replaceAll('~0','~')],root);
  assert.deepEqual(pointer(spec,row.spec_ref.pointer),row.expected);
  assert.deepEqual(pointer([m,measurement],row.measurement_ref.pointer),row.actual);
 }
});

test('rejects wrong modes and duplicate accepted selections',()=>{
 const {spec,lock,measurement}=data();
 spec.frames[0].elements[0].colors[0].mode='dark';
 assert.throws(()=>compareDesign(spec,[measurement],lock),/mode/);
 lock.design.mapping[0].elements[0].mode='dark'; measurement.mode='dark';
 lock.design.mapping[0].elements.push(structuredClone(lock.design.mapping[0].elements[0]));
 assert.throws(()=>compareDesign(spec,[measurement],lock),/duplicate element selection/);
});

test('multiple modes are sorted independently of selection and measurement order',()=>{
 const {spec,lock,measurement}=data();
 const color=spec.frames[0].elements[0].colors[0]; color.mode='dark';
 spec.frames[0].elements[0].colors.push({...color,mode:'light'});
 lock.design.mapping[0].elements=[{element_id:'title',mode:'light'},{element_id:'title',mode:'dark'}];
 const light=structuredClone(measurement), dark=structuredClone(measurement);
 light.mode='light'; dark.mode='dark'; light.actual.rect.width=102;
 const first=compareDesign(spec,[light,dark],lock);
 lock.design.mapping[0].elements.reverse();
 const second=compareDesign(spec,[dark,light],lock);
 const semantic=rows=>rows.map(({spec_ref,measurement_ref,...row})=>row);
 assert.deepEqual(semantic(first),semantic(second));
 assert.deepEqual(first.filter(r=>r.property==='size.width').map(r=>[r.mode,r.actual]),[['dark',101],['light',102]]);
});

test('compares the primary computed font family',()=>{
 const {spec,lock,measurement}=data();
 spec.frames[0].elements[0].typography.family='Montserrat';
 measurement.actual.typography.family='"Montserrat", sans-serif';
 assert.equal(compareDesign(spec,[measurement],lock).find(r=>r.property==='typography.family').status,'passed');
 measurement.actual.typography.family='Arial, sans-serif';
 assert.equal(compareDesign(spec,[measurement],lock).find(r=>r.property==='typography.family').status,'failed');
});

test('requires an explicit reason for a different frame viewport',()=>{
 const {spec,lock,measurement}=data();
 lock.design.mapping[0].viewport={width:1200,height:700}; measurement.viewport=lock.design.mapping[0].viewport;
 assert.throws(()=>compareDesign(spec,[measurement],lock),/viewport.*reason/i);
 lock.design.mapping[0].size_mismatch_reason='Responsive viewport accepted';
 assert.ok(compareDesign(spec,[measurement],lock).every(row=>row.status==='passed'));
 lock.design.mapping[0].size_mismatch_reason='  ';
 assert.throws(()=>compareDesign(spec,[measurement],lock),/viewport.*reason/i);
});

test('blocks non-ready states unless the observed state confirms them',()=>{
 const {spec,lock,measurement}=data();
 for (const [state,field] of [['focus','focus'],['disabled','disabled'],['filled','value_empty'],['validation-error','invalid']]) {
  lock.design.mapping[0].state=measurement.state=state;
  measurement.observed_state={hover:false,focus:false,focus_visible:false,disabled:false,value_empty:true,invalid:false};
  let rows=compareDesign(spec,[measurement],lock);
  assert.equal(rows.length,1); assert.equal(rows[0].status,'blocked'); assert.match(rows[0].reason,/state/i);
  measurement.observed_state[field]=state==='filled'?false:true;
  rows=compareDesign(spec,[measurement],lock);
  assert.ok(rows.every(row=>row.status==='passed'),state);
  delete measurement.observed_state;
  assert.equal(compareDesign(spec,[measurement],lock)[0].status,'blocked');
 }
});
