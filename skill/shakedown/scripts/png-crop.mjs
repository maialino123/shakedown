import { readFile, writeFile } from 'node:fs/promises';
import { isEntrypoint } from './is-entrypoint.mjs';
import { PNG } from 'pngjs';
import { decodePng } from './vision-compare.mjs';

export function cropPng({ bytes, rect }) {
  const image = decodePng(bytes);
  if (!rect) throw new Error('invalid crop bounds');
  const { x, y, width, height } = rect;
  if (![x, y, width, height].every(Number.isSafeInteger) || x < 0 || y < 0 || width < 1 || height < 1 || width > 1024 || height > 1024 || x + width > image.width || y + height > image.height) throw new Error('invalid crop bounds');
  const result = new PNG({ width, height });
  for (let row = 0; row < height; row++) image.data.copy(result.data, row * width * 4, ((y + row) * image.width + x) * 4, ((y + row) * image.width + x + width) * 4);
  return { bytes: PNG.sync.write(result), rect: { x, y, width, height }, scale: 1, width, height };
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2), values = {};
    for (let i = 0; i < args.length; i += 2) {
      if (!['--input', '--rect', '--out'].includes(args[i]) || args[i + 1] === undefined) throw new Error('invalid arguments');
      values[args[i]] = args[i + 1];
    }
    if (!values['--input'] || !values['--rect'] || !values['--out']) throw new Error('input, rect and out are required');
    const { bytes, ...metadata } = cropPng({ bytes: await readFile(values['--input']), rect: JSON.parse(values['--rect']) });
    await writeFile(values['--out'], bytes);
    console.log(JSON.stringify(metadata));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
