import { build } from 'esbuild';
import { copyFile, cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export async function materializeVariant(target, recipe) {
  if (recipe.path !== 'variant.mjs' || typeof recipe.before !== 'string' || !recipe.before || typeof recipe.after !== 'string' || recipe.before === recipe.after) throw new Error('Invalid mutation recipe');
  const path = join(target, recipe.path), source = await readFile(path, 'utf8'), offset = source.indexOf(recipe.before);
  if (offset < 0 || source.indexOf(recipe.before, offset + recipe.before.length) >= 0) throw new Error('Mutation must match exactly once');
  await writeFile(path, source.slice(0, offset) + recipe.after + source.slice(offset + recipe.before.length));
}
export async function buildFixture(target, output) {
  const scratch = await mkdtemp(join(tmpdir(), 'shakedown-build-'));
  try {
    const working = join(scratch, 'target'), modules = join(scratch, 'node_modules');
    await cp(target, working, { recursive: true });
    await symlink(join(dirname(fileURLToPath(import.meta.url)), 'node_modules'), modules, 'dir');
    await build({ entryPoints: [join(working, 'app.mjs')], bundle: true, format: 'esm', platform: 'browser', outfile: resolve(output, 'app.js'), absWorkingDir: working, nodePaths: [modules], preserveSymlinks: true });
    await Promise.all([copyFile(join(target, 'index.html'), join(output, 'index.html')), copyFile(join(target, 'styles.css'), join(output, 'styles.css')), copyFile(join(target, 'media/clip.webm'), join(output, 'clip.webm'))]);
  } finally { await rm(scratch, { recursive: true, force: true }); }
}
