import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../skill/shakedown/package.json', import.meta.url));
const { PNG } = require('pngjs');
import { existsSync } from 'node:fs';

const helper = new URL('../skill/shakedown/scripts/vision-compare.mjs', import.meta.url);
test('PNG comparison helper exists', () => {
  assert.ok(existsSync(helper), 'PNG comparator must exist');
});

test('comparison preserves originals and applies ROI, masks, alpha and strict limit', async () => {
  const { comparePng } = await import(helper);
  const image = (pixels) => { const png = new PNG({ width: 2, height: 2 }); png.data = Buffer.from(pixels.flat()); return PNG.sync.write(png); };
  const black = [0, 0, 0, 255], white = [255, 255, 255, 255];
  const baseline = image([black, black, black, black]), current = image([white, black, black, black]);
  const policy = { roi: { x: 0, y: 0, width: 2, height: 2 }, masks: [], threshold: 0.1, include_aa: true, max_diff_pixels: 1 };
  const original = Buffer.from(current);
  const equal = comparePng({ baseline, current, dimensions: { width: 2, height: 2 }, policy });
  assert.equal(equal.diff_pixels, 1); assert.equal(equal.exceeded, false); assert.deepEqual(current, original);
  assert.equal(comparePng({ baseline, current, dimensions: { width: 2, height: 2 }, policy: { ...policy, max_diff_pixels: 0 } }).exceeded, true);
  assert.equal(comparePng({ baseline, current, dimensions: { width: 2, height: 2 }, policy: { ...policy, masks: [{ x: 0, y: 0, width: 1, height: 1 }] } }).diff_pixels, 0);
  assert.equal(comparePng({ baseline, current: image([[255, 255, 255, 0], black, black, black]), dimensions: { width: 2, height: 2 }, policy }).diff_pixels, 0);
  assert.throws(() => comparePng({ baseline, current, dimensions: { width: 2, height: 2 }, policy: { ...policy, masks: [{ x: 1, y: 1, width: 2, height: 2 }] } }));
  assert.throws(() => comparePng({ baseline, current: Buffer.from('bad'), dimensions: { width: 2, height: 2 }, policy }));
  assert.throws(() => comparePng({ baseline, current, dimensions: { width: 3, height: 2 }, policy }));
});

