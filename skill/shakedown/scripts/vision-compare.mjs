import { createHash } from 'node:crypto';
import pixelmatch from 'pixelmatch';
import { readFile, writeFile } from 'node:fs/promises';
import { isEntrypoint } from './is-entrypoint.mjs';
import { PNG } from 'pngjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodePng(bytes, expected) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 33 || bytes.length > 67108864 || !bytes.subarray(0, 8).equals(signature) || bytes.toString('ascii', 12, 16) !== 'IHDR') throw new Error('malformed PNG');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  if (!width || !height || width > 4096 || height > 4096 || (expected && (width !== expected.width || height !== expected.height))) throw new Error('incompatible PNG dimensions');
  const image = PNG.sync.read(bytes, { checkCRC: true });
  if (image.width !== width || image.height !== height || image.data.length !== width * height * 4) throw new Error('malformed PNG');
  return image;
}

function within(rect, bounds) {
  return rect && ['x', 'y', 'width', 'height'].every(k => Number.isSafeInteger(rect[k])) && rect.x >= bounds.x && rect.y >= bounds.y && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= bounds.x + bounds.width && rect.y + rect.height <= bounds.y + bounds.height;
}

export function comparePng({ baseline, current, dimensions, policy }) {
  const a = decodePng(baseline, dimensions), b = decodePng(current, { width: a.width, height: a.height });
  const { roi, masks, threshold, include_aa, max_diff_pixels } = policy;
  if (!within(roi, { x: 0, y: 0, width: a.width, height: a.height }) || !Array.isArray(masks) || masks.some(mask => !within(mask, roi)) || typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 1 || typeof include_aa !== 'boolean' || !Number.isSafeInteger(max_diff_pixels) || max_diff_pixels < 0) throw new Error('invalid comparison policy');
  const width = roi.width, height = roi.height, first = Buffer.alloc(width * height * 4), second = Buffer.alloc(width * height * 4), masked = new Uint8Array(width * height);
  for (const mask of masks) for (let y = mask.y; y < mask.y + mask.height; y++) for (let x = mask.x; x < mask.x + mask.width; x++) masked[(y - roi.y) * width + x - roi.x] = 1;
  let effectivePixels = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = y * width + x, dst = pixel * 4, src = ((y + roi.y) * a.width + x + roi.x) * 4;
    if (!masked[pixel]) {
      effectivePixels++;
      for (let c = 0; c < 3; c++) { first[dst+c] = Math.round(a.data[src+c] * a.data[src+3] / 255); second[dst+c] = Math.round(b.data[src+c] * b.data[src+3] / 255); }
    }
    first[dst+3] = second[dst+3] = 255;
  }
  if (!effectivePixels) throw new Error('comparison has no effective pixels');
  const diff = new PNG({ width, height });
  const diffPixels = pixelmatch(first, second, diff.data, width, height, { threshold, includeAA: include_aa });
  return { engine: 'pixelmatch@7.1.0', baseline_sha256: digest(baseline), current_sha256: digest(current), diff_pixels: diffPixels, effective_pixels: effectivePixels, exceeded: diffPixels > max_diff_pixels, diff_png: PNG.sync.write(diff) };
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2), values = {};
    for (let i = 0; i < args.length; i += 2) {
      if (!['--baseline', '--current', '--policy', '--out', '--diff'].includes(args[i]) || args[i + 1] === undefined) throw new Error('invalid arguments');
      values[args[i]] = args[i + 1];
    }
    if (['--baseline', '--current', '--policy', '--out', '--diff'].some(key => !values[key])) throw new Error('baseline, current, policy, out and diff are required');
    const [baseline, current] = await Promise.all([readFile(values['--baseline']), readFile(values['--current'])]);
    const { diff_png, ...result } = comparePng({ baseline, current, policy: JSON.parse(values['--policy']) });
    await writeFile(values['--diff'], diff_png);
    await writeFile(values['--out'], JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

