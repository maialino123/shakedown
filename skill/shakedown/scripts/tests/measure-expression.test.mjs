import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as helper from '../measure.mjs';

test('expression validates inputs and JSON-encodes selectors', () => {
  assert.equal(typeof helper.probeExpression, 'function');
  assert.throws(() => helper.probeExpression({ probe: 'bad' }), /unknown probe/);
  assert.throws(() => helper.probeExpression({ probe: 'element-overlap' }), /other-selector/);
  const selector = '[data-name="x\'\\y"]';
  const expression = helper.probeExpression({ probe: 'text-clipping', selector });
  assert.ok(expression.includes(JSON.stringify(selector)));
  assert.doesNotThrow(() => new Function(`return ${expression}`));
});

test('CLI emits only the safely encoded expression', () => {
  const selector = '[data-value="a\'b"]';
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../measure.mjs', import.meta.url)), '--probe', 'unlinked-hex', '--selector', selector, '--explorers', '["https://example.test"]'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), helper.probeExpression({ probe: 'unlinked-hex', selector, explorers: ['https://example.test'] }));
});

test('design expression requires identity and safely encodes configuration', () => {
  assert.throws(() => helper.probeExpression({probe:'design-properties',selector:'#a'}), /check/);
  const options={probe:'design-properties',selector:'#a',checkId:'C1',state:'ready',frameId:'desktop',elementId:'a',designElement:{gaps:[{peer:'b',axis:'x',selector:'#b'}]}};
  const expression=helper.probeExpression(options);
  assert.ok(expression.includes(JSON.stringify(options.designElement)));
  assert.doesNotThrow(()=>new Function(`return ${expression}`));
  assert.throws(()=>helper.probeExpression({...options, designElement:{gaps:[{peer:'b',axis:'x'}]}}),/peer/);
});
