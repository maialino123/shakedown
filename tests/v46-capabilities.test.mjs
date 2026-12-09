import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(`skill/shakedown/${p}`,'utf8');
test('capability catalog links all operations and scripts',()=>{const s=read('SKILL.md');assert.match(s,/argument-hint: "[^"\n]+"/);assert.ok(s.split('\n').length<=300);for(const word of ['--interview','--codify','--issue','--scenarios','--iterations','--saturation','--focus','--tester-model','--scenario-model','measure.mjs','vision-compare.mjs','png-crop.mjs','design-compare.mjs','domain-map.mjs','codify.mjs','context.mjs','validate-report.mjs','render-report.mjs','config.mjs','doctor.mjs','design-properties','--plan','validate-plan.mjs','render-plan.mjs'])assert.ok(s.includes(word),word);for(const [,link] of s.matchAll(/\]\((references\/[^)]+)\)/g))assert.ok(existsSync(`skill/shakedown/${link}`),link);const config=read('references/config.md');for(const text of ['--require-config','model hint unsupported','delegation','effective_model','--scenarios','exclusive ownership'])assert.ok(config.includes(text),text);});

test('structural check: opt-in handback documents observed role facts and scenario artifact',()=>{
 const config=read('references/config.md');
 for(const contract of [/compares every role and value with its own dispatch observations/,/missing, extra or incorrect role/,/unexecuted scenario/,/performed scenario also requires its validated `scenarios\.json`/,/blocks publication and codification/,/confirm termination and exclusive ownership/,/refuse redirected input or output paths/]) assert.match(config,contract);
});

test('verification is conditional, read-only and main-owned',()=>{
 const skill=read('SKILL.md'), brief=read('references/verifier.md'), config=read('references/config.md');
 for(const text of ['--verifier-model MODEL','verify` in project config','references/verifier.md']) assert.ok(skill.includes(text),text);
 for(const text of ['never run a browser','Never ask a question','single final message','downgrade-to-Suspected','self-verified (no independent verifier)']) {
   if(text==='single final message') assert.match(brief,/one final message/);
   else assert.ok(brief.includes(text),text);
 }
 for(const text of ['gpt-5.6-luna','gpt-5.6-terra','gpt-5.6-sol','`strong`','verify: off']) assert.ok(config.includes(text),text);
});

test('setup is checked with doctor, and --fix waits for the user', () => {
 const s = read('SKILL.md');
 const check = s.indexOf('`node <skill-dir>/scripts/doctor.mjs`'), fix = s.indexOf('`node <skill-dir>/scripts/doctor.mjs --fix`');
 assert.ok(check > s.indexOf('## Common path') && check < s.indexOf('Before branching'), 'doctor runs first in the common path');
 assert.ok(fix > check, 'doctor --fix follows a failed check');
 assert.match(s, /ask the user before running `node <skill-dir>\/scripts\/doctor\.mjs --fix`/);
});
