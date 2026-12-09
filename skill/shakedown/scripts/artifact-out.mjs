import { closeSync, lstatSync, openSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

// Artifacts are evidence: each attempt writes a new file, so a failed retry can never leave an
// older success at the path the tester reads, and an existing file or symlink is never replaced.
// Containment is checked on the real parent directory before and after the exclusive create.
// A concurrent writer replacing ancestors of the run directory is outside this contract: the
// tester owns its run directory exclusively (see references/evidence-report.md).

function inside(root, path) {
  const rel = relative(root, path);
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function checkTarget(target) {
  let exists = true;
  try {
    lstatSync(target);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    exists = false;
  }
  if (exists) throw new Error('--out already exists as a file or symlink; choose a new path for each attempt');
}

export function resolveOutPath(out, cwd = process.cwd()) {
  if (typeof out !== 'string' || !out.trim()) throw new Error('--out is required');
  if (isAbsolute(out)) throw new Error('--out must be relative to the run directory');
  const target = resolve(cwd, out);
  const rel = relative(cwd, target);
  if (!rel || !inside(resolve(cwd), target)) throw new Error('--out must stay inside the run directory');
  if (!target.endsWith('.json')) throw new Error('--out must name a .json file');
  let parent;
  try {
    parent = realpathSync(dirname(target));
    if (!statSync(parent).isDirectory()) throw new Error('not a directory');
  } catch {
    throw new Error(`--out directory does not exist: ${dirname(rel)}`);
  }
  if (!inside(realpathSync(cwd), parent)) throw new Error('--out must stay inside the run directory');
  checkTarget(target);
  return target;
}

export function writeArtifact(target, content, cwd = process.cwd()) {
  const checked = resolveOutPath(relative(cwd, target), cwd);
  const parent = realpathSync(dirname(checked));
  const destination = join(parent, basename(checked));
  // O_CREAT|O_EXCL fails on any existing entry, including a symlink planted after the check.
  const fd = openSync(destination, 'wx', 0o644);
  let complete = false;
  try {
    writeFileSync(fd, content); // loops until every byte is written
    if (realpathSync(dirname(checked)) !== parent || !inside(realpathSync(cwd), parent)) throw new Error('--out directory changed during write');
    complete = true;
  } finally {
    try {
      closeSync(fd);
    } catch (error) {
      complete = false;
      throw error;
    } finally {
      if (!complete) unlinkSync(destination);
    }
  }
}
