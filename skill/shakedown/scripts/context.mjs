import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, realpathSync, lstatSync, readlinkSync } from 'node:fs';
import { resolve, relative, isAbsolute, dirname, join, sep } from 'node:path';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const args = Object.fromEntries(Array.from({ length: (process.argv.length - 2) / 2 }, (_, i) => [process.argv[2 + i * 2], process.argv[3 + i * 2]]));
function git(repo, ...argv) {
  const result = spawnSync('git', ['-C', repo, ...argv], { maxBuffer: 128 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString().trim() || `git ${argv[0]} failed`);
  return result.stdout;
}
const inside = (root, path) => { const r = relative(root, path); return r === '' || (!r.startsWith(`..${sep}`) && r !== '..' && !isAbsolute(r)); };
function physicalPath(path) {
  try { return realpathSync(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = dirname(path);
    if (parent === path) throw error;
    return join(physicalPath(parent), path.slice(parent.length + 1));
  }
}
function ownedFiles(root) {
  const canonical = join(root, '.agents/skills/shakedown');
  let stamp;
  try { stamp = JSON.parse(readFileSync(join(canonical, 'install-stamp.json'), 'utf8')); } catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return []; throw error; }
  if (![1, 2].includes(stamp.version) || !stamp.canonical || typeof stamp.canonical !== 'object') return [];
  const owned = [];
  for (const [name, digest] of Object.entries(stamp.canonical)) {
    const path = resolve(canonical, name);
    if (!inside(canonical, path)) continue;
    try { if (lstatSync(path).isFile() && hash(readFileSync(path)) === digest) owned.push(relative(root, path)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  if (Object.keys(stamp.canonical).length && Object.entries(stamp.canonical).every(([name, digest]) => {
    const path = resolve(canonical, name);
    try { return inside(canonical, path) && lstatSync(path).isFile() && hash(readFileSync(path)) === digest; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  })) owned.push(relative(root, join(canonical, 'node_modules')));
  owned.push(relative(root, join(canonical, 'install-stamp.json')));
  for (const [name, signature] of Object.entries(stamp.outputs || {})) {
    const path = resolve(root, name);
    if (!inside(root, path)) continue;
    try {
      const stat = lstatSync(path);
      const actual = stat.isSymbolicLink() ? `symlink:${readlinkSync(path)}` : stat.isFile() ? `file:${hash(readFileSync(path))}` : null;
      if (actual === signature) owned.push(relative(root, path));
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return owned;
}
try {
  const repoArg = args['--repo'], artifactArg = args['--artifacts'], out = args['--out'], operation = args['--operation'];
  if (![repoArg, artifactArg, out].every(p => p && isAbsolute(p)) || !['pr', 'explore'].includes(operation)) throw new Error('expected absolute --repo, --artifacts, --out and --operation pr|explore');
  const repo = realpathSync(repoArg), artifacts = physicalPath(resolve(artifactArg));
  let root;
  try { root = git(repo, 'rev-parse', '--show-toplevel').toString().trim(); }
  catch (error) {
    if (operation === 'pr' || !error.message.includes('not a git repository')) throw error;
  }
  let context = { schema_version: 4, repo: root || repo, artifacts, head: null, base: null, merge_base: null, diff_status: 'unavailable', diff_digest: null, changed_files: [], dirty: false, source_map_reuse: false };
  if (root) {
    root = realpathSync(root);
    const head = git(root, 'rev-parse', '--verify', 'HEAD^{commit}').toString().trim();
    if (operation === 'pr' && !args['--base']) throw new Error('PR requires --base');
    let base = null, mergeBase = null;
    if (args['--base']) {
      base = git(root, 'rev-parse', '--verify', `${args['--base']}^{commit}`).toString().trim();
      mergeBase = git(root, 'merge-base', head, base).toString().trim();
    }
    const exclusions = ownedFiles(root);
    if (inside(root, artifacts)) exclusions.push(relative(root, artifacts));
    const pathspec = ['--', '.', ...exclusions.filter(Boolean).map(p => `:(exclude,literal)${p}`)];
    const changed = new Set();
    const digest = createHash('sha256');
    const append = (label, data) => { digest.update(`${label}\0${data.length}\0`); digest.update(data); };
    const collect = (label, diffArgs) => {
      const files = git(root, 'diff', '--name-only', '-z', ...diffArgs, ...pathspec).toString().split('\0').filter(Boolean);
      for (const name of files) changed.add(name);
      const patch = git(root, 'diff', '--binary', '--no-ext-diff', ...diffArgs, ...pathspec);
      append(label, patch);
      return { files, diff: patch.toString() };
    };
    const committed = mergeBase ? collect('committed', [mergeBase, head]) : null;
    const staged = collect('staged', ['--cached']);
    const unstaged = collect('unstaged', []);
    const untracked = git(root, 'ls-files', '--others', '--exclude-standard', '-z', ...pathspec).toString().split('\0').filter(Boolean).sort().map(name => {
      changed.add(name);
      const path = join(root, name), stat = lstatSync(path);
      const bytes = stat.isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path);
      append(`untracked:${name}:${stat.mode}`, bytes);
      return { path: name, sha256: hash(bytes), mode: stat.mode };
    });
    context = { schema_version: 4, repo: root, artifacts, head, base, merge_base: mergeBase, diff_status: mergeBase ? 'available' : 'unavailable', diff_digest: digest.digest('hex'), changed_files: [...changed].sort(), dirty: staged.files.length > 0 || unstaged.files.length > 0 || untracked.length > 0, committed, staged, unstaged, untracked, source_map_reuse: true };
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(context, null, 2) + '\n');
} catch (error) { console.error(error.message); process.exitCode = 1; }
