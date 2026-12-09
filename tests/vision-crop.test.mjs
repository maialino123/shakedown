import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PNG } = createRequire(new URL('../skill/shakedown/package.json', import.meta.url))('pngjs');
import { existsSync } from 'node:fs';

const helper = new URL('../skill/shakedown/scripts/png-crop.mjs', import.meta.url);
test('lossless crop helper exists', () => {
  assert.ok(existsSync(helper), 'crop helper must exist');
});

test('crop copies exact source RGBA and rejects malformed or out-of-bounds inputs', async () => {
  const { cropPng } = await import(helper);
  const image = new PNG({ width: 3, height: 2 });
  for (let i = 0; i < image.data.length; i++) image.data[i] = i * 7;
  const bytes = PNG.sync.write(image);
  const rect = { x: 1, y: 0, width: 2, height: 2 };
  const result = cropPng({ bytes, rect });
  const output = PNG.sync.read(result.bytes);
  for (let y = 0; y < 2; y++) assert.deepEqual(output.data.subarray(y * 8, y * 8 + 8), image.data.subarray((y * 3 + 1) * 4, (y * 3 + 3) * 4));
  assert.deepEqual(result.rect, rect); assert.equal(result.scale, 1);
  assert.throws(() => cropPng({ bytes: Buffer.from('changed'), rect }));
  assert.throws(() => cropPng({ bytes, rect: { x: 2, y: 0, width: 2, height: 2 } }));
});
