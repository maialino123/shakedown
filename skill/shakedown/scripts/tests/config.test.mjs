import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import Ajv from 'ajv';
import { validateConfig, resolveConfig } from '../config.mjs';

const script=resolve('skill/shakedown/scripts/config.mjs');
const schema=JSON.parse(readFileSync('skill/shakedown/references/config.schema.json'));
const valid=new Ajv().compile(schema);
const corpus=[{}, {preset:'economy'}, {preset:'balanced'}, {preset:'unknown'}, {preset:null}, {verify:'auto'}, {verify:'off'}, {verify:'bad'}, {verify:null}, {delegation:'auto'}, {delegation:'off',roles:{}}, {roles:{tester:{},scenario:{model:' x ',agent:'a'},verifier:{agent:'v'}}}, null, [], {delegation:null}, {delegation:'bad'}, {x:1}, {roles:[]}, {roles:{x:{}}}, {roles:{tester:null}}, {roles:{tester:{x:1}}}, {roles:{scenario:{model:'  '}}}, {roles:{tester:{agent:3}}}, JSON.parse('{"__proto__":1}'), JSON.parse('{"roles":{"tester":{"__proto__":1}}}')];
test('schema and validator agree on valid and invalid inputs',()=>{ for(const value of corpus) assert.equal(validateConfig(value),valid(value),JSON.stringify(value)); });
test('resolution is isolated, preserves inputs and role agents',()=>{const config={delegation:'off',roles:{tester:{model:'old',agent:'a'},scenario:{model:'s'}}}; const copy=structuredClone(config); assert.deepEqual(resolveConfig(config,{testerModel:'new'}),{preset:'economy',delegation:'off',verify:'auto',roles:{tester:{tier:'standard',model:'new',agent:'a'},scenario:{tier:'small',model:'s'},verifier:{tier:'strong'}}}); assert.deepEqual(config,copy); assert.deepEqual(resolveConfig({},{}),{preset:'economy',delegation:'auto',verify:'auto',roles:{tester:{tier:'standard'},scenario:{tier:'small'},verifier:{tier:'strong'}}}); assert.throws(()=>resolveConfig({roles:{tester:{model:''}}},{testerModel:'ok'})); });
test('presets select tiers while explicit models and agents take precedence',()=>{
 const balanced=resolveConfig({preset:'balanced',roles:{scenario:{model:'configured',agent:'reader'}}});
 assert.equal(balanced.roles.scenario.tier,'standard'); assert.equal(balanced.roles.scenario.model,'configured'); assert.equal(balanced.roles.scenario.agent,'reader');
 const flagged=resolveConfig({preset:'balanced',roles:{scenario:{model:'configured',agent:'reader'}}},{scenarioModel:'flag'});
 assert.equal(flagged.roles.scenario.model,'flag'); assert.equal(flagged.roles.scenario.agent,'reader'); assert.equal(flagged.roles.tester.tier,'standard');
 const verifier=resolveConfig({preset:'balanced',verify:'off',roles:{verifier:{model:'configured',agent:'reader'}}},{verifierModel:'flag'});
 assert.equal(verifier.verify,'off'); assert.deepEqual(verifier.roles.verifier,{tier:'strong',model:'flag',agent:'reader'});
 assert.equal(resolveConfig({preset:'economy'}).roles.verifier.tier,'strong');
 assert.throws(()=>resolveConfig({}, {verifierModel:' '}));
 assert.throws(()=>resolveConfig({preset:'unknown'}),/preset/);
});

test('diagnostics identify invalid fields without exposing config contents',t=>{
 const root=mkdtempSync(join(tmpdir(),'tp-diagnostic-')); t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'.shakedown')); const file=join(root,'.shakedown/config.json'), sentinel='SENTINEL_PRIVATE_CONTENT';
 const run=()=>spawnSync(process.execPath,[script,'--project',root],{encoding:'utf8'});
 writeFileSync(file,`{"roles": ${sentinel}}`); let result=run();
 assert.equal(result.status,1); assert.match(result.stderr,/config\.json/); assert.doesNotMatch(result.stderr,new RegExp(sentinel));
 for(const [value,path,rule] of [[{roles:{tester:{model:sentinel,agent:42}}},/roles\.tester\.agent/,/nonblank string/],[{roles:{tester:{[sentinel]:1}}},/roles\.tester/,/unknown key/],[{delegation:sentinel},/delegation/,/auto.*off/]]){
   writeFileSync(file,JSON.stringify(value)); result=run(); assert.equal(result.status,1); assert.match(result.stderr,path); assert.match(result.stderr,rule); assert.doesNotMatch(result.stderr,new RegExp(sentinel));
 }
});
test('CLI distinguishes missing, invalid and unsafe config',t=>{const dir=mkdtempSync(join(tmpdir(),'tp-config-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const root=join(dir,'project');mkdirSync(root); const run=(...args)=>spawnSync(process.execPath,[script,'--project',root,...args],{encoding:'utf8'});assert.equal(run().status,0); assert.equal(run('--require-config').status,1); assert.equal(JSON.parse(run('--tester-model','x').stdout).roles.tester.model,'x'); for(const args of [['--bad'],['--tester-model'],['--project',root],['--tester-model',' ']]) assert.equal(run(...args).status,1); mkdirSync(join(root,'.shakedown'));const file=join(root,'.shakedown/config.json');writeFileSync(file,'{');assert.equal(run().status,1);writeFileSync(file,JSON.stringify({roles:{tester:{model:'old',agent:'a'}}}));assert.equal(JSON.parse(run('--tester-model','new').stdout).roles.tester.agent,'a');rmSync(file);symlinkSync(join(dir,'missing'),file);assert.equal(run().status,1);rmSync(file);writeFileSync(join(dir,'outside'),'{}');symlinkSync(join(dir,'outside'),file);assert.equal(run().status,1);rmSync(file);mkdirSync(file);assert.equal(run().status,1);rmSync(file,{recursive:true});symlinkSync(script,join(dir,'config-link.mjs'));assert.equal(spawnSync(process.execPath,[join(dir,'config-link.mjs'),'--project',root],{encoding:'utf8'}).status,0);});

test('separate roots ignore parent preferences and resolve both model flags',t=>{
 const parent=mkdtempSync(join(tmpdir(),'tp-roots-')); t.after(()=>rmSync(parent,{recursive:true,force:true}));
 mkdirSync(join(parent,'.shakedown')); writeFileSync(join(parent,'.shakedown/config.json'),JSON.stringify({delegation:'off'}));
 const first=join(parent,'first'), second=join(parent,'second'); mkdirSync(first); mkdirSync(second); mkdirSync(join(first,'.shakedown'));
 writeFileSync(join(first,'.shakedown/config.json'),JSON.stringify({roles:{tester:{agent:'worker'},scenario:{agent:'reader'}}}));
 const run=(root,...args)=>spawnSync(process.execPath,[script,'--project',root,...args],{encoding:'utf8'});
 const a=run(first,'--tester-model','tester','--scenario-model','scenario','--verifier-model','verifier'); assert.equal(a.status,0,a.stderr);
 assert.deepEqual(JSON.parse(a.stdout),{preset:'economy',delegation:'auto',verify:'auto',roles:{tester:{tier:'standard',model:'tester',agent:'worker'},scenario:{tier:'small',model:'scenario',agent:'reader'},verifier:{tier:'strong',model:'verifier'}}});
 const b=run(second); assert.equal(b.status,0,b.stderr); assert.deepEqual(JSON.parse(b.stdout),{preset:'economy',delegation:'auto',verify:'auto',roles:{tester:{tier:'standard'},scenario:{tier:'small'},verifier:{tier:'strong'}}});
 assert.equal(run(first,'--scenario-model',' ').status,1);
 rmSync(join(first,'.shakedown'),{recursive:true}); symlinkSync(join(parent,'missing'),join(first,'.shakedown'));
 assert.equal(run(first).status,1);
});
