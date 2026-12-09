import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { startFixture } from '../fixture/server.mjs';
import { browserSkip } from './support/browser.mjs';

const read = p => readFileSync(resolve('fixture/scenarios', p), 'utf8');

test('scenario server exposes only permitted evaluator assets', async () => {
  const server = await startFixture();
  try {
    for (const p of ['/scenarios/', '/scenarios/clean.html', '/scenarios/app.js', '/scenarios/styles.css']) assert.equal((await fetch(server.origin + p)).status, 200, p);
    for (const p of ['/scenarios/requirements.md', '/scenarios/ground-truth.json', '/server.mjs', '/scenarios/%2e%2e/server.mjs', '/scenarios/../server.mjs']) assert.equal((await fetch(server.origin + p)).status, 404, p);
    assert.equal((await fetch(server.origin + '/scenarios/', {method:'POST'})).status, 405);
  } finally { await server.stop(); }
});

test('consumer copy contains only selected assets and cannot serve controls', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-consumer-'));
  try {
    mkdirSync(join(dir, 'scenarios'));
    copyFileSync(resolve('fixture/server.mjs'), join(dir, 'server.mjs'));
    for (const file of ['index.html','app.js','styles.css']) copyFileSync(resolve('fixture/scenarios',file), join(dir,'scenarios',file));
    assert.deepEqual(readdirSync(join(dir,'scenarios')).sort(), ['app.js','index.html','styles.css']);
    const {startFixture: startConsumer} = await import(`file://${join(dir,'server.mjs')}`);
    const server = await startConsumer();
    try {
      for (const p of ['/scenarios/','/scenarios/app.js','/scenarios/styles.css']) assert.equal((await fetch(server.origin+p)).status, 200);
      for (const p of ['/scenarios/clean.html','/scenarios/requirements.md','/scenarios/ground-truth.json','/server.mjs','/clean.html','/design/']) assert.equal((await fetch(server.origin+p)).status, 404, p);
    } finally { await server.stop(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('seeded and clean rendered flows meet their independent controls', {timeout: 180000, skip: browserSkip()}, async t => {
  const session = `tp-scenario-${randomUUID()}`;
  const dir = mkdtempSync(join(tmpdir(), 'tp-scenario-'));
  let canaryHits = 0;
  const canary = http.createServer((req, res) => { canaryHits++; res.end('unexpected'); });
  await new Promise((resolve, reject) => { canary.once('error', reject); canary.listen(0, '127.0.0.1', resolve); });
  const canaryUrl = `http://127.0.0.1:${canary.address().port}/canary`;
  const ab = resolve('skill/shakedown/scripts/ab');
  const cmd = (args, input) => new Promise((ok, fail) => {
    const p = spawn(ab, ['--session', session, '--json', ...args], {stdio:['pipe','pipe','pipe']});
    let out='', err=''; p.stdout.on('data', d => out+=d); p.stderr.on('data', d => err+=d); p.on('error', fail);
    p.on('close', code => { try { if (code) throw new Error(err || out); const x=JSON.parse(out); if (!x.success) throw new Error(out); ok(x); } catch(e) { fail(e); } }); p.stdin.end(input);
  });
  const actions = [];
  const evalJS = async s => (await cmd(['eval','--stdin'], s)).data.result;
  const click = id => { actions.push({action:'click', id}); return evalJS(`document.querySelector(${JSON.stringify('#'+id)}).click()`); };
  const set = (id, value) => { actions.push({action:'set', id, value}); return evalJS(`{const e=document.querySelector(${JSON.stringify('#'+id)}); e.value=${JSON.stringify(value)}; e.dispatchEvent(new Event('change',{bubbles:true}));}`); };
  const text = id => evalJS(`document.querySelector(${JSON.stringify('#'+id)}).textContent`);
  const sleep = () => new Promise(r => setTimeout(r, 350));
  try {
    // A data URL embeds the exact served assets. All network URLs are aborted,
    // including navigations and writes to the fixture origin itself.
    await cmd(['network','route','**/*','--abort']);
    await cmd(['open','about:blank']);
    await evalJS(`fetch(${JSON.stringify(canaryUrl)}, {method:'POST'}).catch(()=>{})`);
    await new Promise(r=>setTimeout(r,100));
    const log = JSON.stringify(await cmd(['network','requests']));
    assert.equal(canaryHits, 0, 'canary reached the network');
    assert.match(log, /canary/); assert.doesNotMatch(log, /"status"\s*:\s*[1-5]\d\d/);
    const open = async clean => {
      let html=read(clean?'clean.html':'index.html');
      html=html.replace('<link rel="stylesheet" href="/scenarios/styles.css">', `<style>${read('styles.css')}</style>`);
      if (!clean) html=html.replace('<script src="/scenarios/app.js" defer></script>', '').replace('</body>', `<script>${read('app.js')}</script></body>`);
      await cmd(['open', `data:text/html;charset=utf-8,${encodeURIComponent(html)}`]);
    };
    const details = async (name='Lunch', amount='1.00') => { await set('description',name); await set('amount',amount); await click('next'); };
    for (const width of [1280,390]) {
      await cmd(['set','viewport',String(width),String(width===1280?800:844)]);
      for (const clean of [false,true]) {
        actions.push({action:'open', build:clean?'clean':'seeded', viewport:width});
        await open(clean); await cmd(['screenshot',join(dir,`${clean?'clean':'seed'}-${width}.png`)]);
        await click('next'); assert.match(await text('error'), /description/i);
        await details('Fraction','0.001'); assert.match(await text('error'), /amount/i);
        await details('Sub-cent','0.010001'); assert.match(await text('error'), /amount/i); assert.equal(await evalJS("document.querySelector('#review').hidden"), true);
        for (const amount of ['1.23', '9999.99', '10000.00']) {
          await details('Valid', amount); assert.equal(await evalJS("!document.querySelector('#review').hidden"), true, amount);
          await click('back');
        }
        await details('Zero','0'); assert.equal(await evalJS("!document.querySelector('#review').hidden"), !clean);
        await open(clean); await details('Penny','0.01'); assert.equal(await evalJS("!document.querySelector('#review').hidden"), true);
        await click('back'); assert.equal(await evalJS("document.querySelector('#description').value"), 'Penny');
        await set('amount','-1'); await click('next'); assert.match(await text('error'), /amount/i);
        await set('amount','0.01'); await click('next');
        await click('back'); await set('description','Edited'); await click('next'); assert.equal((await text('review-details')).includes('Edited'), clean);
        await click('confirm'); await sleep(); assert.equal((await text('confirmation')).includes('Edited'), clean);
        await open(clean); await set('role','viewer'); await click('direct'); assert.equal(await evalJS("!document.querySelector('#review').hidden"), !clean);
        if (!clean) { await click('confirm'); await sleep(); assert.match(await text('count'), /1/); }
        await open(clean); await details(); await set('role','viewer'); await click('confirm'); await sleep(); assert.match(await text('count'), clean ? /0/ : /1/);
        await open(clean); await details(); await click('failure'); await click('confirm'); await sleep(); assert.match(await text('status'), /failed/i); assert.match(await text('count'), /0/); await click('retry'); assert.equal(await evalJS("document.querySelector('#confirm').disabled"), !clean);
        if (clean) { assert.equal(await text('status'), ''); await click('confirm'); await sleep(); assert.match(await text('count'), /1/); }
        await open(clean); await details(); assert.equal(await evalJS("document.querySelector('#confirm').click(); document.querySelector('#confirm').click(); document.querySelector('#status').textContent"), 'Pending…'); await sleep(); assert.match(await text('count'), clean ? /1/ : /2/);
        await open(clean); assert.match(await text('count'), /0/);
        for(let i=1;i<=4;i++) { await details(`Record ${i}`); await click('confirm'); await sleep(); assert.match(await text('count'), new RegExp(String(i))); await click('new'); }
        assert.equal(await evalJS("document.querySelector('#page-next').disabled"), !clean);
        if (clean) { await click('page-next'); assert.match(await text('records'), /Record 4/); }
      }
    }
    const finalLog = await cmd(['network','requests']);
    writeFileSync(join(dir,'network-ledger.json'), JSON.stringify(finalLog,null,2));
    writeFileSync(join(dir,'actions.json'), JSON.stringify(actions,null,2));
    const networkRequests = finalLog.data.requests.filter(request => /^https?:/.test(request.url));
    assert.equal(networkRequests.length, 1, 'unexpected network request');
    assert.equal(networkRequests[0].url, canaryUrl);
    assert.equal(networkRequests[0].status, undefined);
    console.log(`SCENARIO_EVIDENCE=${dir}`);
  } finally { try { await cmd(['close']); } finally { await new Promise(resolve => canary.close(resolve)); } }
});
