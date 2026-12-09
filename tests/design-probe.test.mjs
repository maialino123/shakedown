import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startFixture } from '../fixture/server.mjs';
import { probeExpression } from '../skill/shakedown/scripts/measure.mjs';
import { browserSkip } from './support/browser.mjs';

test('design probe measures real CSS geometry and blocks missing or ambiguous targets', { skip: browserSkip(process.env.SHAKEDOWN_TEST_SKILL_DIR) }, async () => {
 const ab=join(process.env.SHAKEDOWN_TEST_SKILL_DIR || resolve('skill/shakedown'),'scripts/ab'), session=`tp-design-${randomUUID()}`, fixture=await startFixture();
 const cmd=(args,input)=>new Promise((ok,fail)=>{
  const child=spawn(ab,['--session',session,'--json',...args],{stdio:['pipe','pipe','pipe']}); let out='',err='';
  child.stdout.on('data',d=>out+=d); child.stderr.on('data',d=>err+=d); child.on('error',fail); child.on('close',code=>{if(code) return fail(new Error(err||out)); try { const response=JSON.parse(out); if (!response.success) throw new Error(response.error); ok(response.data.result); } catch(e) { fail(e); }}); child.stdin.end(input);
 });
 const evalJs=code=>cmd(['eval','--stdin'],code);
 const options={probe:'design-properties',selector:'#target',checkId:'C1',state:'ready',frameId:'desktop',elementId:'target',designElement:{colors:['color'],gaps:[{peer:'peer',axis:'x',selector:'#peer'}]}};
 try {
  await cmd(['open',fixture.origin]); await cmd(['set','viewport','1280','800']);
  await evalJs(`document.documentElement.style.fontSize='20px'; document.body.innerHTML=${JSON.stringify('<div id="target" style="position:absolute;left:100px;top:80px;box-sizing:content-box;width:5rem;height:20px;padding:4px;border:2px solid;color:rgba(10,20,30,.5);font:400 20px/24px Arial;letter-spacing:0px;border-radius:2px 4px 6px 8px">Hello</div><div id="peer" style="position:absolute;left:230px;top:80px;width:20px;height:20px"></div>')}`);
  const measured=await evalJs(probeExpression(options));
  await cmd(['set','viewport','1280','800','2']);
  const retina=await evalJs(probeExpression(options)); assert.equal(retina.context.dpr,2); assert.equal(retina.actual.rect.width,112); assert.equal(retina.actual.gaps[0].value,18);
  await cmd(['set','viewport','1280','800','1']);
  await evalJs(`document.body.style.width='3000px'; document.body.style.height='3000px'; window.scrollTo(50,40)`);
  const scrolled=await evalJs(probeExpression(options)); assert.equal(scrolled.context.scroll.x,50); assert.equal(scrolled.context.scroll.y,40); assert.equal(scrolled.actual.rect.document_x,100); assert.equal(scrolled.actual.rect.document_y,80);
  await evalJs(`window.scrollTo(0,0); document.body.innerHTML='<div id="scroller" style="position:absolute;left:20px;top:20px;width:200px;height:100px;overflow:scroll"><div style="width:500px;height:500px;position:relative"><div id="target" style="position:absolute;left:100px;top:70px;width:100px;height:20px;font:16px/20px Arial">Hello</div><div id="peer" style="position:absolute;left:240px;top:70px;width:20px;height:20px"></div></div></div>'; document.querySelector('#scroller').scrollTo(30,20)`);
  const nested=await evalJs(probeExpression(options)); assert.equal(nested.actual.gaps[0].value,40); assert.ok(nested.context.scroll.containers.some(c=>c.selector==='#scroller' && c.x===30 && c.y===20));
  await evalJs(`Object.defineProperty(document.fonts,'ready',{configurable:true,value:new Promise(resolve=>setTimeout(resolve,100))})`);
  const delayed=await evalJs(probeExpression(options)); assert.equal(delayed.readiness.status,'ready'); assert.equal(delayed.readiness.fonts_loaded,true);
  await evalJs(`Object.defineProperty(document.fonts,'check',{configurable:true,value:()=>false})`);
  const fallback=await evalJs(probeExpression(options)); assert.equal(fallback.readiness.status,'blocked'); assert.match(fallback.readiness.reason,/font unavailable/);
  await evalJs(`delete document.fonts.check; Object.defineProperty(document.fonts,'ready',{configurable:true,value:new Promise(()=>{})})`);
  const timeout=await evalJs(probeExpression(options)); assert.equal(timeout.readiness.status,'blocked'); assert.match(timeout.readiness.reason,/timeout/);
  await evalJs(`delete document.fonts.ready; document.body.innerHTML=${JSON.stringify('<div id="target" style="position:absolute;left:100px;top:80px;box-sizing:content-box;width:5rem;height:20px;padding:4px;border:2px solid;color:rgba(10,20,30,.5);font:400 20px/24px Arial;letter-spacing:0px;border-radius:2px 4px 6px 8px">Hello</div><div id="peer" style="position:absolute;left:230px;top:80px;width:20px;height:20px"></div>')}`);
  await evalJs(`document.documentElement.style.fontSize='16px'`);
  const root16=await evalJs(probeExpression(options)); assert.equal(root16.actual.rect.width,92); assert.equal(root16.context.root_font_size,16);
  const invalid=await evalJs(probeExpression({...options,selector:'['})); assert.match(invalid.readiness.reason,/invalid selector/);
  const noPeer=await evalJs(probeExpression({...options,designElement:{gaps:[{peer:'peer',axis:'x',selector:'#absent'}]}})); assert.match(noPeer.readiness.reason,/peer.*exactly one/);
  await evalJs(`document.querySelector('#peer').insertAdjacentHTML('afterend','<div id="peer" style="display:none"></div>')`);
  const duplicatePeer=await evalJs(probeExpression(options)); assert.match(duplicatePeer.readiness.reason,/peer.*exactly one/);
  await evalJs(`document.querySelectorAll('#peer')[1].remove(); document.querySelector('#peer').style.display='none'`);
  const hiddenPeer=await evalJs(probeExpression(options)); assert.match(hiddenPeer.readiness.reason,/peer.*visibly/);
  await evalJs(`document.querySelector('#peer').style.display='block'; document.querySelector('#target').style.zoom='1.5'`);
  const zoomed=await evalJs(probeExpression(options)); assert.ok(zoomed.errors.some(e=>e.property==='size' && /zoom/.test(e.reason)));
  await evalJs(`document.querySelector('#target').style.zoom='1'; document.head.insertAdjacentHTML('beforeend','<style id="motion">@keyframes tp-motion { from { left: 100px } to { left: 200px } }</style>'); document.querySelector('#target').style.animation='tp-motion 1s linear infinite alternate'`);
  const moving=await evalJs(probeExpression(options)); assert.equal(moving.readiness.status,'blocked'); assert.match(moving.readiness.reason,/timeout/);
  await evalJs(`document.querySelector('#target').style.animation='none'; document.querySelector('#motion').remove()`);
  assert.equal(measured.readiness.status,'ready',JSON.stringify(measured));
  assert.equal(measured.actual.rect.width,112); assert.equal(measured.actual.padding.left,4); assert.equal(measured.actual.gaps[0].value,18);
  assert.deepEqual(measured.actual.colors[0].value,[10,20,30,0.5]); assert.equal(measured.actual.copy,'Hello'); assert.equal(measured.context.root_font_size,20);
  assert.deepEqual(measured.actual.radius.bottom_left,{x:8,y:8});
  await evalJs(`document.querySelector('#target').insertAdjacentHTML('afterend','<div id="target" style="display:none"></div>')`);
  const duplicate=await evalJs(probeExpression(options)); assert.equal(duplicate.readiness.status,'blocked'); assert.match(duplicate.readiness.reason,/exactly one/);
  const missing=await evalJs(probeExpression({...options,selector:'#missing'})); assert.equal(missing.readiness.status,'blocked'); assert.match(missing.readiness.reason,/exactly one/);
  await evalJs(`document.querySelectorAll('#target')[1].remove(); document.querySelector('#target').style.transform='scale(2)'`);
  const scaled=await evalJs(probeExpression(options)); assert.ok(scaled.errors.some(e=>e.property==='size' && /transform/.test(e.reason)));
  for (const [node,property,value] of [['#target','scale','2'],['body','rotate','10deg'],['body','translate','5px'],['body','perspective','500px']]) {
   await evalJs(`document.querySelector('#target').style.transform='none'; document.querySelector(${JSON.stringify(node)}).style[${JSON.stringify(property)}]=${JSON.stringify(value)}`);
   const transformed=await evalJs(probeExpression(options)); assert.ok(transformed.errors.some(e=>e.property==='size' && /transform/.test(e.reason)),property);
   await evalJs(`document.querySelector(${JSON.stringify(node)}).style[${JSON.stringify(property)}]=''`);
  }
  await evalJs(`document.body.innerHTML='<svg id="target" width="100" height="50" style="font:16px/20px Arial"><text y="20">Icon</text></svg>'`);
  const svg=await evalJs(probeExpression({...options,designElement:{colors:['color']}})); assert.equal(svg.readiness.status,'ready'); assert.equal(svg.actual.copy,'Icon'); assert.equal(svg.actual.rect.width,100);
  await evalJs(`document.body.innerHTML='<div id="target" style="width:100px;height:20px;font:16px/20px Arial">Hello</div>'; let reads=0; Object.defineProperty(document.querySelector('#target'),'innerText',{get(){if (++reads>4) throw new Error('copy error'); return 'Hello'}})`);
  const broken=await evalJs(probeExpression({...options,designElement:{}})); assert.equal(broken.readiness.status,'blocked');
  await evalJs(`document.body.innerHTML='<div id="target" style="width:100px;height:20px"></div>'`);
  await evalJs(`document.querySelector('#target').style.opacity='0'`);
  const hiddenTarget=await evalJs(probeExpression(options)); assert.match(hiddenTarget.readiness.reason,/target.*visibly/);
  await evalJs(`document.head.insertAdjacentHTML('beforeend','<style>input::placeholder, textarea::placeholder { color: rgb(12, 34, 56) }</style>'); document.body.innerHTML='<input id="target" placeholder="Search" style="font:16px/20px Arial"><textarea id="text" placeholder="Comment" style="font:16px/20px Arial"></textarea>'`);
  const placeholder=await evalJs(probeExpression({...options,designElement:{colors:['placeholder-color']}}));
  assert.equal(placeholder.actual.copy,'Search'); assert.equal(placeholder.actual.copy_source,'placeholder'); assert.deepEqual(placeholder.actual.colors[0].value,[12,34,56,1]);
  const textarea=await evalJs(probeExpression({...options,selector:'#text',designElement:{colors:['placeholder-color']}}));
  assert.equal(textarea.actual.copy,'Comment'); assert.equal(textarea.actual.copy_source,'placeholder');
  await evalJs(`document.querySelector('#target').value='Typed'; document.querySelector('#target').focus()`);
  const filled=await evalJs(probeExpression({...options,state:'focus',designElement:{}}));
  assert.equal(filled.actual.copy,'Typed'); assert.notEqual(filled.actual.copy_source,'placeholder'); assert.equal(filled.observed_state.focus,true); assert.equal(filled.observed_state.value_empty,false);
  await evalJs(`document.querySelector('#target').disabled=true`);
  const disabled=await evalJs(probeExpression({...options,state:'disabled',designElement:{}}));
  assert.equal(disabled.observed_state.disabled,true);
  for (const attrs of ['type="password"','autocomplete="current-password"','autocomplete="new-password"','autocomplete="one-time-code"','autocomplete="section-login cc-number"','autocomplete="cc-csc"']) {
   await evalJs(`document.body.innerHTML='<input id="target" ${attrs} placeholder="Private" style="font:16px/20px Arial">'; document.querySelector('#target').value='secret-regression-value'`);
   const sensitive=await evalJs(probeExpression({...options,designElement:{}}));
   assert.ok(!JSON.stringify(sensitive).includes('secret-regression-value'),attrs);
   assert.ok(sensitive.errors.some(e=>e.property==='copy' && /sensitive/i.test(e.reason)),attrs);
   await evalJs(`document.querySelector('#target').value=''`);
   const empty=await evalJs(probeExpression({...options,designElement:{}}));
   assert.equal(empty.actual.copy,'Private',attrs); assert.equal(empty.actual.copy_source,'placeholder');
  }
  await evalJs(`document.body.innerHTML='<input id="target" type="password" style="font:16px/20px Arial">'; Object.defineProperty(document.querySelector('#target'),'value',{get(){throw new Error('sensitive value read')}})`);
  const unread=await evalJs(probeExpression({...options,designElement:{}}));
  assert.equal(unread.readiness.status,'ready'); assert.equal(unread.observed_state.value_empty,null); assert.ok(unread.errors.some(e=>e.property==='copy' && /sensitive/i.test(e.reason)));
 } finally { try { await cmd(['close']); } finally { await fixture.stop(); } }
});
