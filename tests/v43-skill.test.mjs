import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const root=resolve('skill/shakedown');
test('4.3 preserves routing description and ships one bounded design reference',()=>{
 const skill=readFileSync(`${root}/SKILL.md`,'utf8');
 assert.ok(skill.includes('description: Verify changed web product behavior or explore a product domain with an agreed scope and durable evidence report. Use for product QA, not generic browser automation or test-suite execution.'));
 assert.equal((skill.match(/Figma link → load/g)||[]).length,1);
 const design=readFileSync(`${root}/references/design.md`,'utf8'); assert.ok(design.split('\n').length<=300); assert.match(design,/Figma MCP unavailable/);
 for (const file of ['SKILL.md','references/design.md','references/pr.md','references/explore.md','references/tester-prompt.md','references/measurements.md']) {
  const path=resolve(root,file), text=readFileSync(path,'utf8');
  for (const [,link] of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) if (!/^[a-z]+:/i.test(link)) assert.ok(existsSync(resolve(dirname(path),link)),`${file}: ${link}`);
 }
 const evals=JSON.parse(readFileSync(`${root}/evals/evals.json`)); for (const id of ['figma-linked','figma-no-link','figma-missing-frame','figma-mcp-unavailable']) assert.ok(evals.some(e=>e.id===id),id);
});
