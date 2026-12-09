import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root='skill/shakedown/';
const read = p => readFileSync(root+p,'utf8');
test('v4 routes and locks before testing using owned browser', () => {
 const skill=read('SKILL.md'), pr=read('references/pr.md'), browser=read('references/browser-and-auth.md'), tester=read('references/tester-prompt.md');
 assert.match(skill,/no arguments/i); assert.match(skill,/references\/pr\.md/); assert.match(skill,/references\/explore\.md/); assert.match(pr,/scope.lock/i); assert.match(pr,/one question/i); assert.match(pr,/before.*(?:testing|test)/i); assert.match(pr,/post.build/i); assert.match(pr,/storybook/i); assert.match(pr,/remote.*head/i); assert.match(pr,/codif/i); assert.match(browser,/scripts\/ab/); assert.match(browser,/0700/); assert.match(browser,/--headed/); assert.match(browser,/Chrome for Testing/); assert.match(tester,/report\.json/); assert.doesNotMatch([skill,pr,browser,tester].join('\n'),/scripts\/tp\.mjs/);
});
test('plain smoke evaluations have stable IDs and assertions',()=>{ const cases=JSON.parse(read('evals/evals.json')); assert.ok(cases.length>=10); for(const c of cases){ assert.ok(c.id && c.prompt && c.expected && c.assertions?.length); } assert.equal(new Set(cases.map(c=>c.id)).size,cases.length); });
