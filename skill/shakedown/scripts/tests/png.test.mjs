import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as compare from '../vision-compare.mjs';

const image = (width, height) => PNG.sync.write(new PNG({ width, height }));
test('comparison rejects unequal sizes and empty effective region', () => {
  const baseline = image(2, 2);
  const policy = { roi: { x: 0, y: 0, width: 2, height: 2 }, masks: [], threshold: 0, include_aa: true, max_diff_pixels: 0 };
  assert.throws(() => compare.comparePng({ baseline, current: image(1, 2), policy }), /dimensions/);
  assert.throws(() => compare.comparePng({ baseline, current: baseline, policy: { ...policy, masks: [policy.roi] } }), /no effective pixels/);
});
test('crop rejects invalid rectangles and malformed PNG', async () => {
  const helper = await import('../png-crop.mjs').catch(() => ({}));
  assert.equal(typeof helper.cropPng, 'function');
  const bytes = image(2, 2);
  for (const rect of [{ x: -1, y: 0, width: 1, height: 1 }, { x: 0.5, y: 0, width: 1, height: 1 }, { x: 1, y: 0, width: 2, height: 1 }, { x: 0, y: 0, width: 0, height: 1 }]) assert.throws(() => helper.cropPng({ bytes, rect }));
  assert.throws(() => helper.cropPng({ bytes: Buffer.from('bad'), rect: { x: 0, y: 0, width: 1, height: 1 } }));
});


test('offline CLIs write comparison and exact crop outputs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-png-'));
  try {
    const input = join(dir, 'input.png'), crop = join(dir, 'crop.png'), diff = join(dir, 'diff.png'), output = join(dir, 'comparison.json');
    writeFileSync(input, image(2, 2));
    const rect = { x: 0, y: 0, width: 1, height: 1 };
    const run = (script, args) => spawnSync(process.execPath, [fileURLToPath(new URL(`../${script}`, import.meta.url)), ...args], { encoding: 'utf8' });
    const cropped = run('png-crop.mjs', ['--input', input, '--rect', JSON.stringify(rect), '--out', crop]);
    assert.equal(cropped.status, 0, cropped.stderr);
    assert.deepEqual(JSON.parse(cropped.stdout), { rect, scale: 1, width: 1, height: 1 });
    assert.deepEqual(PNG.sync.read(readFileSync(crop)).data, PNG.sync.read(readFileSync(input)).data.subarray(0, 4));
    const policy = { roi: { x: 0, y: 0, width: 2, height: 2 }, masks: [], threshold: 0, include_aa: true, max_diff_pixels: 0 };
    const compared = run('vision-compare.mjs', ['--baseline', input, '--current', input, '--policy', JSON.stringify(policy), '--out', output, '--diff', diff]);
    assert.equal(compared.status, 0, compared.stderr);
    assert.equal(JSON.parse(readFileSync(output)).diff_pixels, 0);
    assert.equal(PNG.sync.read(readFileSync(diff)).width, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});