import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const dir = await mkdtemp(join(tmpdir(), 'shakedown-vision-media-'));
const output = join(dir, 'clip.webm');
const args = ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=12:duration=3', '-an', '-c:v', 'libvpx-vp9', '-deadline', 'good', '-cpu-used', '0', '-threads', '1', '-b:v', '0', '-crf', '30', '-map_metadata', '-1', '-y', output];
try {
  await writeFile(join(dir, 'ledger.json'), JSON.stringify({ resources: [output] }));
  const result = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (result.error || result.status !== 0) throw new Error(result.error?.message || result.stderr);
  await rename(output, join(dirname(fileURLToPath(import.meta.url)), 'clip.webm'));
} finally { await rm(dir, { recursive: true, force: true }); }
