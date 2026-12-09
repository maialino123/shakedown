import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDesignSpec } from '../design-compare.mjs';

const spec = () => ({schema_version:1,frames:[{id:'desktop',file_key:'key',node_id:'1:2',file_version:null,captured_at:'2026-11-30T00:00:00Z',source_url:'https://figma.com/design/key/a?node-id=1-2',viewport:{width:1280,height:800},png:'design/frame.png',raw:['design/raw/metadata.json'],elements:[{id:'title',node_id:'1:3',selector:'#title',role:'heading',name:'Title',size:{width:100,height:20},unsupported:['spacing','colors','typography','radius','copy'].map(property=>({property,reason:'not supplied'})),source:['design/raw/metadata.json']}]}]});
test('validates a spec and rejects malformed and nonfinite inputs', () => {
 assert.equal(validateDesignSpec(spec()),true);
 for (const mutate of [s=>s.frames=[], s=>s.frames[0].viewport.width=NaN, s=>s.frames[0].captured_at='invalid',s=>s.frames[0].elements[0].source=['elsewhere'],s=>s.frames.push(structuredClone(s.frames[0])),s=>s.frames[0].elements.push(structuredClone(s.frames[0].elements[0])),s=>s.frames[0].elements[0].unsupported=[{property:'size',reason:'unknown'}],s=>s.frames[0].elements[0].spacing={gaps:[{peer:'absent',axis:'x',value:1}]},s=>s.frames[0].elements[0].colors=[{property:'color',value:[0,0,0,2]}]]) {
  const s=spec(); mutate(s); assert.throws(()=>validateDesignSpec(s));
 }
});

test('permits property-specific unavailable values without inventing defaults',()=>{
 const s=spec(), e=s.frames[0].elements[0];
 e.typography={family:'Arial',weight:400,size:16,letter_spacing:0};
 e.unsupported=e.unsupported.filter(x=>x.property!=='typography');
 e.unsupported.push({property:'typography.line_height',reason:'not specified'});
 assert.equal(validateDesignSpec(s),true);
 e.typography.line_height=20;
 assert.throws(()=>validateDesignSpec(s),/conflicting unsupported/);
});
