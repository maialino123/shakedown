import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, cp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root=resolve('.'), fixture=resolve('fixture/vision'), node=process.execPath;
// Opt-in proof: needs the vision fixture's own dependencies (npm ci in fixture/vision) and
// Playwright's Chromium (npx playwright install chromium there).
const proofSkip=['@playwright/test','esbuild'].every(name=>existsSync(join(fixture,'node_modules',name,'package.json')))?false:'vision fixture dependencies are not installed (npm ci in fixture/vision)';
const hash=x=>createHash('sha256').update(x).digest('hex');
const json=x=>JSON.stringify(x,null,2)+'\n';
async function serve(dir) {
 const code=`import {createFixtureServer} from ${JSON.stringify(new URL('../fixture/vision/server.mjs',import.meta.url).href)}; const s=createFixtureServer(process.argv[1]); s.listen(0,'127.0.0.1',()=>console.log(s.address().port));`;
 const child=spawn(node,['--input-type=module','-e',code,dir],{stdio:['ignore','pipe','pipe']});
 let err=''; child.stderr.on('data',d=>err+=d);
 const port=await new Promise((ok,fail)=>{child.once('error',fail); child.once('exit',()=>fail(new Error(`server exited: ${err}`))); child.stdout.once('data',d=>ok(Number(String(d).trim())));});
 assert.ok(port,err); return {child,url:`http://127.0.0.1:${port}`};
}
test('same generated spec fails d01 on independent assertion and passes clean', {timeout:180000, skip:proofSkip}, async t=>{
 const { buildFixture, materializeVariant } = await import('../fixture/vision/build.mjs');
 const script=await readFile('skill/shakedown/scripts/codify.mjs','utf8'); assert.match(script,/eligibility/, 'v4 codify preparation must exist');
 const scratch=await mkdtemp(join(tmpdir(),'tp-v4-proof-')); const servers=[];
 t.after(async()=>{for(const s of servers) s.child.kill(); await rm(scratch,{recursive:true,force:true});});
 const expected=JSON.parse(await readFile(join(fixture,'expected.json'))), recipe=JSON.parse(await readFile(join(fixture,'mutations/development.json'))).recipes.find(x=>x.id==='d01');
 const viewport=expected.profile.viewport, checklist=[{id:'C1',description:'Initial indicator intensity'}], revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim();
 const finding={id:'d01',check_id:'C1',title:'Indicator intensity',certainty:'Confirmed',investigation_class:'confirmed defect',check_status:'failed',expected:{description:'Initial intensity is 0.5',source:'fixture/vision/expected.json',quote:'initial.item-a.emissive_intensity = 0.5; tolerance.scene = 0.0001'},observed:'Initial intensity is 0.05',actions:['Open the initial scene and wait for rendered assets'],revision,url:'http://127.0.0.1',state:'rest',viewport,evidence:['observation.txt'],quantitative:false,measurements:[]};
 const report={schema_version:4,run_id:'v4-codify',operation:'explore',context:'context.json',revision,target_kind:'app',environment:'synthetic fixture',identity:'local tester',checklist,viewports:[viewport],coverage:[{check_id:'C1',viewport,status:'failed',evidence:['observation.txt']}],status:'failed',findings:[finding],added_exploration:[],blockers:[],cleanup:'servers stopped'};
 report.auth={mode:'human-profile',auth_in_scope:false,environment_class:'local',note:'Synthetic fixture'};
 for(const [name,value] of [['context.json',{schema_version:4,head:revision}],['scope-lock.json',{checklist,viewports:[viewport]}],['report.json',report]]) await writeFile(join(scratch,name),json(value));
 await writeFile(join(scratch,'observation.txt'),'Synthetic fixture observation.');
 const prepare=spawnSync(node,[resolve('skill/shakedown/scripts/codify.mjs'),'--report',join(scratch,'report.json'),'--artifacts',scratch,'--out',join(scratch,'codify-plan.json')],{encoding:'utf8'}); assert.equal(prepare.status,0,prepare.stderr);
 const plan=JSON.parse(await readFile(join(scratch,'codify-plan.json'))); assert.equal(plan.eligible[0].id,'d01'); assert.equal(plan.eligible[0].expected.source,'fixture/vision/expected.json');
 for(const variant of ['d01','clean']) {const target=join(scratch,variant), output=join(scratch,`${variant}-build`); await mkdir(target); await mkdir(output); for(const name of ['app.mjs','variant.mjs','index.html','styles.css','media']) await cp(join(fixture,name),join(target,name),{recursive:true}); if(variant==='d01') await materializeVariant(target,recipe); await buildFixture(target,output); servers.push(await serve(output));}
 await symlink(join(fixture,'node_modules'),join(scratch,'node_modules'),'dir');
 const spec=`import { test, expect } from '@playwright/test';\ntest('initial indicator intensity', async ({ page }) => {\n  await page.goto('/');\n  await page.waitForFunction(() => { const s = window.__shakedown?.scene(); return s && s.assets_ready && s.render_generation === s.rendered_generation && s.media?.[0]?.content_nonblack; });\n  await page.screenshot({ path: process.env.PROOF_SCREENSHOT });\n  const value = await page.evaluate(() => window.__shakedown.scene().objects.find(o => o.id === 'item-a').material.emissive_intensity);\n  expect(Math.abs(value - ${expected.initial['item-a'].emissive_intensity}), 'expected ${expected.initial['item-a'].emissive_intensity} within ${expected.tolerance.scene}; observed ' + value).toBeLessThanOrEqual(${expected.tolerance.scene});\n});\n`;
 const specPath=join(scratch,'regression.spec.mjs'); await writeFile(specPath,spec); await writeFile(join(scratch,'playwright.config.cjs'),`module.exports = { testDir: ${JSON.stringify(scratch)}, testMatch: 'regression.spec.mjs', timeout: 30000, workers: 1, reporter: 'line', use: { baseURL: process.env.BASE_URL, viewport: ${JSON.stringify(viewport)}, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } } };`);
 const record=join(scratch,'record'); await mkdir(record,{recursive:true}); await writeFile(join(record,'regression.spec.mjs'),spec);
 const results=[]; for(let i=0;i<2;i++) {const name=['d01','clean'][i], args=[join(fixture,'node_modules/@playwright/test/cli.js'),'test','--config',join(scratch,'playwright.config.cjs'),specPath]; const r=spawnSync(node,args,{cwd:scratch,encoding:'utf8',env:{...process.env,BASE_URL:servers[i].url,PROOF_SCREENSHOT:join(record,`${name}.png`),FORCE_COLOR:'0'},timeout:60000}); const bytes=await readFile(specPath); const result={variant:name,command:[node,...args],exit:r.status,signal:r.signal,error:r.error?.message,stdout:r.stdout,stderr:r.stderr,spec_sha256:hash(bytes)}; results.push(result); await writeFile(join(record,`${name}.json`),json(result)); }
 const version=spawnSync(node,[join(fixture,'node_modules/@playwright/test/cli.js'),'--version'],{encoding:'utf8'}).stdout.trim();
 const browserCheck=spawnSync(node,['-e',`const {chromium}=require(${JSON.stringify(join(fixture,'node_modules/@playwright/test'))}); (async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']}); console.log(b.version()); await b.close()})().catch(e=>{console.error(e);process.exitCode=1})`],{encoding:'utf8'}); assert.equal(browserCheck.status,0,browserCheck.stderr); const browserVersion=browserCheck.stdout.trim(); assert.ok(browserVersion);
 await writeFile(join(record,'proof.json'),json({source_revision:revision,expectation_source:'fixture/vision/expected.json',expected:expected.initial['item-a'].emissive_intensity,tolerance:expected.tolerance.scene,runner:version,browser:`Chromium ${browserVersion}`,spec_sha256:hash(spec),results:results.map(({variant,exit,spec_sha256})=>({variant,exit,spec_sha256}))}));
 assert.equal(results[0].exit,1,JSON.stringify(results[0])); assert.match(results[0].stdout+results[0].stderr,/expected 0\.5 within 0\.0001; observed 0\.05/); console.log('d01 assertion failed as expected');
 assert.equal(results[1].exit,0,JSON.stringify(results[1])); assert.equal(results[0].spec_sha256,results[1].spec_sha256); console.log('clean passed');
});
