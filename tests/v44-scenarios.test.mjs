import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const root = 'skill/shakedown';
const read = path => readFileSync(`${root}/${path}`, 'utf8');

test('scenario activation and sequential ownership preserve both defaults', () => {
 const skill = read('SKILL.md'), pr = read('references/pr.md'), explore = read('references/explore.md');
 assert.match(skill, /Delegate at most one tester when supported/);
 assert.match(skill, /When scenario discovery applies[^\n]*pr --scenarios[^\n]*explore --scenarios[^\n]*at most one pre-lock scenario worker/);
 assert.match(pr, /without `--scenarios`[^\n]*no scenario/i);
 assert.match(explore, /explore --scenarios[^\n]*all 12[^\n]*without `--scenarios`[^\n]*no scenario/i);
 assert.match(skill, /Without delegation support, main performs that pass as a separate step/);
});

test('scenario reference specifies dimensions, budgets, independent review and selection', () => {
 const ref = read('references/scenario.md');
 const schema = JSON.parse(read('references/scenarios.schema.json'));
 for (const dimension of schema.definitions.dimension.enum) assert.ok(ref.includes(`\`${dimension}\``), dimension);
 assert.equal(schema.definitions.dimension.enum.length, 12);
 for (const term of [/all 12 dimensions/i, /--iterations N/, /--saturation/, /25 iterations/i, /two consecutive/i, /exactly ONE concrete situation/, /different dimension AND different trigger/i, /variant[^\n]*not reset/i, /dimension rotation/i, /scenario-results\.tsv/, /composite score.*dropped/i, /validateScenarios/, /pending main review/, /independent.*source/i, /duplicate.*trigger.*outcome/i, /severity/i, /safe.*reproduc/i, /user.*select/i, /no browser/i, /no recursive/i]) assert.match(ref, term);
 assert.ok(ref.split('\n').length <= 60);
});

test('scenario author cases and bundled attribution exist', () => {
 const cases = JSON.parse(read('evals/evals.json'));
 for (const id of ['scenario-pr-off','scenario-pr-full','scenario-explore-default','scenario-explore-full','scenario-iterations','scenario-saturation','scenario-duplicate-variant','scenario-authority','scenario-severity','scenario-unsafe','scenario-fallback','scenario-untrusted']) assert.ok(cases.some(c => c.id === id), id);
 assert.ok(existsSync(`${root}/licenses/autoresearch-MIT.txt`));
 assert.match(read('NOTICE.txt'), /autoresearch-MIT\.txt/);
});
