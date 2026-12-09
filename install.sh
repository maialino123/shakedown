#!/usr/bin/env bash
set -eu
if [ "$#" -lt 1 ] || [ "$#" -gt 2 ] || { [ "$#" -eq 2 ] && [ "$2" != "--force" ]; }; then
  echo 'usage: install.sh <target-project>|--user [--force]' >&2; exit 1
fi
SOURCE_DIR=$(cd -- "$(dirname -- "$0")" && pwd -P)
export SOURCE_DIR
node --input-type=module - "$@" <<'NODE'
import { lstatSync, realpathSync, mkdirSync, readFileSync, writeFileSync, readdirSync, cpSync, rmSync, renameSync, symlinkSync, readlinkSync } from 'node:fs';
import { resolve, join, dirname, relative, isAbsolute } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const fail = (message, code = 1) => { console.error(message); process.exit(code); };
const exists = p => { try { lstatSync(p); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = p => hash(readFileSync(p));
const same = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]);
const ignored = new Set(['node_modules', 'install-stamp.json', 'tests', 'eval', 'evals', 'artifacts', '.claude-plugin']);
const authorOnly = rel => rel === 'scripts/tests' || rel.startsWith('scripts/tests/');
const protectedExtras = ['tests', 'eval', 'evals', 'artifacts', 'scripts/tests'];
function tree(root, sub = '', skip = true) {
  const out = {};
  for (const item of readdirSync(join(root, sub), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (skip && !sub && ignored.has(item.name)) continue;
    const rel = sub ? `${sub}/${item.name}` : item.name, path = join(root, rel);
    if (skip && authorOnly(rel)) continue;
    if (item.isDirectory()) Object.assign(out, tree(root, rel, skip));
    else if (item.isFile()) out[rel] = digest(path);
    else throw new Error(`unexpected entry in skill: ${rel}`);
  }
  return out;
}
function signature(path) {
  if (!exists(path)) return null;
  const stat = lstatSync(path);
  return stat.isSymbolicLink() ? `symlink:${readlinkSync(path)}` : stat.isFile() ? `file:${digest(path)}` : 'other';
}
function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error(`dependency provisioning failed: ${cmd}${result.error ? `: ${result.error.message}` : ''}`);
}
try {
  if (Number(process.versions.node.split('.')[0]) < 22) fail('shakedown requires Node 22 or newer');
  // The runtime table lives in the skill so doctor.mjs can use it from every install channel.
  const { RUNTIMES, renderAgent, findBrowserBuild } = await import(pathToFileURL(join(process.env.SOURCE_DIR, 'skill/shakedown/scripts/runtimes.mjs')).href);
  const user = process.argv[2] === '--user', force = process.argv[3] === '--force';
  const scope = user ? 'user' : 'project';
  if (user && !process.env.HOME) fail('HOME is required for user installation');
  const requested = resolve(user ? (process.env.HOME || '') : process.argv[2]);
  if (/[\r\n\x00]/.test(requested) || !exists(requested) || !lstatSync(requested).isDirectory() || lstatSync(requested).isSymbolicLink()) fail('target must be an existing real directory');
  const target = realpathSync(requested), canonical = join(target, RUNTIMES.codex.skillPaths[scope]);
  const source = join(process.env.SOURCE_DIR, 'skill/shakedown'), stampFile = join(canonical, 'install-stamp.json');
  const previous = join(target, '.agents/skills/testpilot');
  if (exists(previous)) console.log(`Notice: an older Testpilot install remains at ${previous}; it is left in place. Remove it, its .claude/.omp skill links and testpilot-* role agents after migrating.`);
  // Antigravity paths (experimental) are written in either scope only when the user's
  // ~/.gemini and ~/.gemini/config are real directories, and every parent directory of an
  // Antigravity output at this scope is a real directory or does not exist yet (at user scope
  // ~/.gemini/config/skills and ~/.gemini/config/agents; in a project .agents/agents). Otherwise
  // Antigravity is skipped with a notice and the other runtimes still install: a symlinked or
  // missing directory (for example one managed by dotfiles) is never created or written through.
  const realDirectory = path => { try { return exists(path) && lstatSync(path).isDirectory() && !lstatSync(path).isSymbolicLink(); } catch { return false; } };
  const antigravityParents = [RUNTIMES.antigravity.skillPaths[scope], `${RUNTIMES.antigravity.agentDirs[scope]}/agent.md`]
    .flatMap(rel => dirname(rel).split('/').map((_, i, parts) => join(target, ...parts.slice(0, i + 1))));
  const unsafeAntigravityParent = antigravityParents.find(dir => exists(dir) && !realDirectory(dir));
  const geminiConfig = !!process.env.HOME && realDirectory(join(process.env.HOME, '.gemini')) && realDirectory(join(process.env.HOME, '.gemini/config'));
  const antigravity = geminiConfig && !unsafeAntigravityParent;
  if (!antigravity) console.log(`Notice: Antigravity paths skipped: ${geminiConfig ? `${unsafeAntigravityParent} is not a real directory.` : '~/.gemini/config is missing or is not a real directory.'}`);
  const desired = tree(source);
  const pkg = JSON.parse(readFileSync(join(source, 'package.json')));
  const lock = JSON.parse(readFileSync(join(source, 'package-lock.json')));
  if (pkg.dependencies['agent-browser'] !== '0.45.0' || JSON.stringify(pkg.dependencies) !== JSON.stringify(lock.packages[''].dependencies)) throw new Error('invalid dependency lock');
  function safeParents(path) {
    const rel = relative(target, dirname(path));
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`destination outside target: ${path}`);
    let dir = target;
    for (const part of rel.split('/').filter(Boolean)) {
      dir = join(dir, part);
      if (exists(dir) && (!lstatSync(dir).isDirectory() || lstatSync(dir).isSymbolicLink())) throw new Error(`unsafe destination parent: ${dir}`);
    }
  }
  let old = null, canonicalOwned = false;
  safeParents(canonical);
  if (exists(canonical)) {
    try {
      if (!lstatSync(canonical).isDirectory() || lstatSync(canonical).isSymbolicLink() || !lstatSync(stampFile).isFile() || lstatSync(stampFile).isSymbolicLink()) throw new Error('invalid stamp');
      old = JSON.parse(readFileSync(stampFile));
      if (old.version !== 2) throw new Error('invalid stamp version');
      canonicalOwned = same(tree(canonical), old.canonical);
      for (const name of protectedExtras) if (exists(join(canonical, name))) canonicalOwned = false;
    } catch { canonicalOwned = false; }
    if (!canonicalOwned && !force) fail('shakedown install conflict: canonical skill is unowned or modified', 2);
  }
  // Runtimes this installer wires up besides the canonical Codex copy: each gets a skill link
  // and one rendered role agent per template. Role agents declare their own tools and tier
  // model, so delegation keeps working when a session gives generic agents no tools.
  // A project-scope Antigravity install reads the canonical copy, so it adds no link there.
  const wired = antigravity ? ['claude', 'omp', 'antigravity'] : ['claude', 'omp'];
  const links = [...new Set(wired.map(id => RUNTIMES[id].skillPaths[scope]))].filter(rel => join(target, rel) !== canonical);
  const agentDirs = Object.fromEntries(wired.filter(id => RUNTIMES[id].agentDirs).map(id => [id, RUNTIMES[id].agentDirs[scope]]));
  const agents = {}, templates = join(source, 'templates/agents');
  for (const name of readdirSync(templates).filter(n => n.endsWith('.md')).sort()) {
    const text = readFileSync(join(templates, name), 'utf8');
    for (const [runtime, dir] of Object.entries(agentDirs)) {
      try { agents[`${dir}/${name}`] = renderAgent(text, runtime); } catch (error) { throw new Error(`${error.message}: ${name}`); }
    }
  }
  const items = [...links, ...Object.keys(agents)];
  const conflicts = new Set();
  if (exists(canonical) && !canonicalOwned) conflicts.add(canonical);
  for (const rel of items) {
    const path = join(target, rel); safeParents(path);
    if (!exists(path)) continue;
    if (!(signature(path) === old?.outputs?.[rel] || (rel in agents && signature(path) === `file:${hash(agents[rel])}`))) conflicts.add(path);
  }
  if (conflicts.size && !force) fail(`shakedown install conflict: protected ${[...conflicts][0]}`, 2);
  function state(path) {
    if (!exists(path)) return null;
    const stat = lstatSync(path);
    if (!stat.isDirectory() || stat.isSymbolicLink()) return signature(path);
    try {
      return JSON.stringify({ files: tree(path, '', path === canonical), stamp: path === canonical ? signature(stampFile) : null,
        extras: path === canonical ? protectedExtras.filter(name => exists(join(path, name))) : [] });
    } catch { return 'unreadable-directory'; }
  }
  const preflight = new Map([canonical, ...items.map(rel => join(target, rel))].map(path => [path, state(path)]));
  function changed(path) {
    safeParents(path);
    if (state(path) === preflight.get(path)) return false;
    if (!force) { const error = new Error(`shakedown install conflict: changed ${path}`); error.exitCode = 2; throw error; }
    return true;
  }
  const wrapperVersion = path => {
    const result = spawnSync(join(path, 'scripts/ab'), ['--version'], { encoding: 'utf8' });
    return !result.error && result.status === 0 && /(?:^|\s)0\.45\.0(?:\s|$)/.test(result.stdout);
  };
  function dependenciesPresent(path) {
    try {
      const installed = JSON.parse(readFileSync(join(path, 'package-lock.json')));
      if (JSON.stringify(installed.packages[''].dependencies) !== JSON.stringify(pkg.dependencies)) return false;
      for (const [name, version] of Object.entries(pkg.dependencies)) {
        const actual = JSON.parse(readFileSync(join(path, 'node_modules', name, 'package.json')));
        if (actual.version !== version) return false;
      }
      return wrapperVersion(path);
    } catch { return false; }
  }
  const browserHome = process.env.HOME || target, browserCache = join(browserHome, '.agent-browser', 'browsers');
  const browser = () => findBrowserBuild(browserHome);
  const unchanged = canonicalOwned && old?.version === 2 && same(old.canonical, desired) && dependenciesPresent(canonical);
  const parent = dirname(canonical);
  mkdirSync(parent, { recursive: true });
  const token = `${process.pid}-${randomBytes(6).toString('hex')}`, stage = join(parent, `.shakedown-stage-${token}`);
  let staged = false;
  try {
    if (!unchanged) {
      staged = true;
      cpSync(source, stage, { recursive: true, filter: p => { const rel = relative(source, p); return p === source || (!ignored.has(rel.split('/')[0]) && !authorOnly(rel)); } });
      run('npm', ['ci'], stage);
      if (!wrapperVersion(stage)) throw new Error('local agent-browser version mismatch');
    } else console.log('Skipped npm ci: local dependencies are present');
    const active = unchanged ? canonical : stage;
    let foundBrowser = browser();
    if (!foundBrowser) {
      run(join(active, 'scripts/ab'), ['install'], active);
      foundBrowser = browser();
      if (!foundBrowser) throw new Error(`Chrome for Testing not found in ${browserCache}`);
    } else console.log(`Skipped browser install: ${foundBrowser}`);
    if (unchanged && changed(canonical)) {
      staged = true;
      cpSync(source, stage, { recursive: true, filter: p => { const rel = relative(source, p); return p === source || (!ignored.has(rel.split('/')[0]) && !authorOnly(rel)); } });
      run('npm', ['ci'], stage);
      if (!wrapperVersion(stage)) throw new Error('local agent-browser version mismatch');
    }
    const outputs = Object.fromEntries([...links.map(rel => [rel, `symlink:${canonical}`]), ...Object.entries(agents).map(([rel, text]) => [rel, `file:${hash(text)}`])]);
    if (staged) writeFileSync(join(stage, 'install-stamp.json'), JSON.stringify({ version: 2, canonical: desired, outputs }, null, 2) + '\n', { mode: 0o600 });
    const backup = join(target, `.shakedown-backup-${Date.now()}-${token}`);
    const journal = [];
    let backupCreated = false;
    function moveAside(path, permanent) {
      if (!exists(path)) return;
      if (!backupCreated) { mkdirSync(backup); backupCreated = true; }
      const name = relative(target, path).replaceAll('/', '__'), destination = join(backup, name);
      const sig = signature(path), stat = lstatSync(path);
      const sha256 = stat.isFile() ? digest(path) : stat.isSymbolicLink() ? hash(readlinkSync(path)) : null;
      renameSync(path, destination);
      journal.push({ path, destination, permanent });
      if (permanent) writeFileSync(`${destination}.json`, JSON.stringify({ original: path, backup: destination, sha256, signature: sig }, null, 2));
    }
    const created = [];
    try {
      if (staged) { moveAside(canonical, changed(canonical) || conflicts.has(canonical)); renameSync(stage, canonical); staged = false; created.push(canonical); }
      else changed(canonical);
      for (const rel of items) {
        const path = join(target, rel);
        if (signature(path) === outputs[rel]) continue;
        moveAside(path, changed(path) || conflicts.has(path));
        mkdirSync(dirname(path), { recursive: true });
        if (rel in agents) writeFileSync(path, agents[rel], { flag: 'wx' }); else symlinkSync(canonical, path, 'dir');
        created.push(path);
      }
      if (!staged && unchanged) {
        const temp = join(canonical, `.install-stamp-${token}.tmp`);
        writeFileSync(temp, JSON.stringify({ version: 2, canonical: desired, outputs }, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
        renameSync(temp, stampFile);
      }
    } catch (e) {
      for (const path of created.reverse()) rmSync(path, { recursive: true, force: true });
      for (const entry of journal.reverse()) { mkdirSync(dirname(entry.path), { recursive: true }); renameSync(entry.destination, entry.path); }
      if (backupCreated) rmSync(backup, { recursive: true, force: true });
      throw e;
    }
    for (const entry of journal) if (!entry.permanent) rmSync(entry.destination, { recursive: true, force: true });
    if (backupCreated && !journal.some(entry => entry.permanent)) rmSync(backup, { recursive: true, force: true });
    console.log(`Scope: ${user ? 'user' : 'project'}\nCodex: ${canonical}\nClaude: ${join(target, RUNTIMES.claude.skillPaths[scope])}\nomp: ${join(target, RUNTIMES.omp.skillPaths[scope])}${antigravity ? `\nAntigravity (experimental; symlink discovery unverified): ${join(target, RUNTIMES.antigravity.skillPaths[scope])}` : ''}\nRole agents: ${Object.values(agentDirs).map(dir => join(target, dir)).join(', ')}\nBrowser command: ${join(canonical, 'scripts/ab')}\nBrowser: ${foundBrowser}; cache: ${browserCache}`);
    console.log('For --codify, obtain approval before adding a Playwright runner to the product project.');
    console.log('shakedown installed');
  } finally { if (staged && exists(stage)) rmSync(stage, { recursive: true, force: true }); }
} catch (error) { fail(`shakedown install failed: ${error.message}`, error.exitCode || 1); }
NODE
