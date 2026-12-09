// Checks that this skill copy can run, lists the installer copies it can see and, with --fix,
// installs missing dependencies and Chrome for Testing in place.
// Usage, from the project root: node <skill-dir>/scripts/doctor.mjs [--fix]
// Exit 0 when every required check passes, 1 otherwise. The writable and installs checks are
// advisory: when they fail they print `warn` and do not change the exit code. The output of the
// checks is meant to be pasted into a public issue: it prints no absolute path and no environment
// variable value. That promise covers the checks only: with --fix, the output can also include
// the verbatim output of npm ci and of the browser installer.
import { accessSync, constants, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isEntrypoint } from './is-entrypoint.mjs';
import { RUNTIMES, findBrowserBuild } from './runtimes.mjs';

const PINNED_BROWSER = '0.45.0';
// Dependencies live in node_modules inside the skill directory, the same layout install.sh uses.
const skillDir = dirname(dirname(fileURLToPath(import.meta.url)));
const real = dir => { try { return realpathSync(dir); } catch { return dir; } };
const home = real(process.env.HOME || homedir());
const project = real(process.cwd());
// Paths under HOME print as ~/... and paths under the project as <project>/..., the deeper root
// winning (HOME on a tie); any other path keeps only its last two segments.
function shown(path) {
  const [root, label] = [[home, '~'], [project, '<project>']]
    .filter(([dir]) => path === dir || path.startsWith(dir + sep))
    .sort((a, b) => b[0].length - a[0].length)[0] ?? [];
  return root ? `${label}${path.slice(root.length)}` : `…/${path.split(sep).slice(-2).join('/')}`;
}
const readJson = name => JSON.parse(readFileSync(join(skillDir, name), 'utf8'));
const pass = detail => ({ ok: true, detail }), failure = detail => ({ ok: false, detail });

function checkNode() {
  const version = process.versions.node;
  return Number(version.split('.')[0]) >= 22 ? pass(version) : failure(`${version}; Node 22 or newer is required`);
}

// The same rule install.sh enforces: agent-browser is pinned and the lockfile matches package.json.
function checkLockfile() {
  let wanted, locked;
  try { wanted = readJson('package.json').dependencies; locked = readJson('package-lock.json').packages[''].dependencies; }
  catch (error) { return failure(`cannot read package.json or package-lock.json (${error.code || error.name})`); }
  if (wanted?.['agent-browser'] !== PINNED_BROWSER) return failure(`package.json does not pin agent-browser ${PINNED_BROWSER}`);
  if (JSON.stringify(locked) !== JSON.stringify(wanted)) return failure('package-lock.json does not match package.json');
  return pass(`agent-browser ${PINNED_BROWSER} pinned; lockfile matches`);
}

function checkDependencies() {
  let wanted;
  try { wanted = readJson('package.json').dependencies; } catch { return failure('cannot read package.json'); }
  for (const [name, version] of Object.entries(wanted)) {
    let actual;
    try { actual = readJson(join('node_modules', name, 'package.json')).version; } catch { return failure(`missing ${name}`); }
    if (actual !== version) return failure(`${name} ${actual} installed, ${version} required`);
  }
  return pass(Object.entries(wanted).map(([name, version]) => `${name} ${version}`).join(', '));
}

function checkWrapper() {
  const result = spawnSync(join(skillDir, 'scripts/ab'), ['--version'], { encoding: 'utf8' });
  const output = (result.stdout || '').trim();
  return !result.error && result.status === 0 && output.split(/\s+/).includes(PINNED_BROWSER)
    ? pass(output) : failure(`scripts/ab --version did not print agent-browser ${PINNED_BROWSER}`);
}

function checkBrowser() {
  const cache = join(home, '.agent-browser/browsers');
  let build;
  // An unreadable cache fails this check instead of aborting, so every other check still reports.
  // It is a permission problem that --fix cannot repair, so the failure carries its own advice.
  try { build = findBrowserBuild(home); }
  catch (error) {
    return { ...failure(`cannot read ${shown(cache)} (${error.code || error.name})`),
      advice: `Fix the permissions of ${shown(cache)} so your user can read it, then run this check again.` };
  }
  if (build) return pass(build);
  let builds = [];
  try { builds = readdirSync(cache).filter(name => name.startsWith('chrome-')).sort().reverse(); } catch {}
  return failure(builds.length ? `no Chrome executable in ${builds.map(name => shown(join(cache, name))).join(', ')}` : `no chrome-* directory in ${shown(cache)}`);
}

function checkWritable() {
  try { accessSync(skillDir, constants.W_OK); return pass('skill directory is writable'); }
  catch { return failure('skill directory is not writable'); }
}

// Installer copies and links each runtime reads, at user scope (HOME) and project scope (the
// current directory). Plugin installs live in the runtime's own cache and are not listed here.
// Runtimes whose skill path resolves to the same directory share one line, so a single copy
// reached through links never reads as several installs. A role agent count is shown only for
// a runtime whose agent directory exists.
function checkInstalls() {
  let agentNames = [];
  try { agentNames = readdirSync(join(skillDir, 'templates/agents')).filter(name => name.endsWith('.md')); } catch {}
  const copies = new Map(), dangling = new Set();
  for (const [scope, root, label] of [['user', home, '~'], ['project', project, '<project>']]) {
    const state = rel => {
      const path = join(root, rel);
      try { if (!lstatSync(path).isSymbolicLink()) return 'present'; } catch { return 'absent'; }
      try { statSync(path); return 'present'; } catch { dangling.add(`${label}/${rel}`); return 'dangling'; }
    };
    for (const runtime of Object.values(RUNTIMES)) {
      const name = runtime.status === 'experimental' ? `${runtime.label} (experimental)` : runtime.label;
      const dir = runtime.agentDirs?.[scope];
      const agentDir = dir && state(dir) === 'present' ? real(join(root, dir)) : null;
      const agents = agentDir ? agentNames.filter(file => state(join(dir, file)) === 'present').length : 0;
      const skill = state(runtime.skillPaths[scope]) === 'present' ? real(join(root, runtime.skillPaths[scope])) : null;
      // Role agents without a skill are listed only when some are present.
      if (!skill && !agents) continue;
      const key = skill ?? `no skill:${scope}`;
      if (!copies.has(key)) copies.set(key, { where: skill ? shown(skill) : 'no skill', skill: !!skill, scopes: new Set(), names: new Set(), agents: new Map() });
      const copy = copies.get(key);
      copy.scopes.add(scope); copy.names.add(name);
      if (agentDir) copy.agents.set(agentDir, `${name} ${agents}/${agentNames.length}`);
    }
  }
  if (dangling.size) return failure(`dangling link ${[...dangling].join(', ')}`);
  if (!copies.size) return pass('no installer copy in ~ or <project>');
  const count = [...copies.values()].filter(copy => copy.skill).length;
  const lines = [...copies.values()].map(copy => `${copy.where}, ${[...copy.scopes].join(' and ')} scope: ${[...copy.names].join(', ')}${copy.agents.size ? `; role agents ${[...copy.agents.values()].join(', ')}` : ''}`);
  return pass([`${count} ${count === 1 ? 'copy' : 'copies'}`, ...lines.map(line => `      - ${line}`)].join('\n'));
}

const CHECKS = { node: checkNode, lockfile: checkLockfile, dependencies: checkDependencies, wrapper: checkWrapper, browser: checkBrowser, writable: checkWritable, installs: checkInstalls };
// Advisory checks report a problem worth knowing about that does not stop this copy from running.
const ADVISORY = new Set(['writable', 'installs']);
const runChecks = () => Object.entries(CHECKS).map(([id, check]) => ({ id, advisory: ADVISORY.has(id), ...check() }));
const requiredPassed = checks => checks.every(check => check.ok || check.advisory);
const passed = (checks, id) => checks.find(check => check.id === id).ok;
// A failure that carries its own advice is out of reach for --fix.
const fixable = (checks, id) => { const check = checks.find(item => item.id === id); return !check.ok && !check.advice; };
const repairable = checks => ['dependencies', 'wrapper', 'browser'].some(id => fixable(checks, id));

// Installs dependencies in place with npm ci only when they fail, then Chrome for Testing through
// the wrapper. A directory created with mkdir is the lock: mkdir fails if another --fix holds it.
function fix(checks) {
  if (!passed(checks, 'node') || !repairable(checks)) return;
  if (!passed(checks, 'writable') || !passed(checks, 'lockfile')) {
    console.error(`doctor: cannot repair ${shown(skillDir)} in place; install Shakedown with install.sh from a clone of the repository instead.`);
    return;
  }
  const lock = join(skillDir, '.doctor-lock');
  try { mkdirSync(lock); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.error(`doctor: another doctor --fix is running on this copy; if none is, remove ${shown(lock)} and retry.`);
    return;
  }
  try {
    const child = { cwd: skillDir, stdio: ['ignore', 2, 2] };
    if (!passed(checks, 'dependencies') || !passed(checks, 'wrapper')) {
      const npm = spawnSync('npm', ['ci'], child);
      if (npm.error || npm.status !== 0) { console.error('doctor: npm ci failed'); return; }
    }
    if (fixable(checks, 'browser')) {
      const install = spawnSync(join(skillDir, 'scripts/ab'), ['install'], child);
      if (install.error || install.status !== 0) console.error('doctor: scripts/ab install failed');
    }
  } finally { rmdirSync(lock); }
}

// Returns whether every required check passed; a failed advisory check prints as a warning.
function report(checks) {
  const ok = requiredPassed(checks);
  console.log(`shakedown doctor: ${shown(skillDir)}`);
  for (const check of checks) console.log(`${check.ok ? 'ok  ' : check.advisory ? 'warn' : 'FAIL'}  ${check.id}: ${check.detail}`);
  if (!ok) {
    if (!passed(checks, 'node')) console.log('Install Node 22 or newer, then run this check again.');
    else if (!passed(checks, 'writable') || !passed(checks, 'lockfile')) console.log('This copy cannot be repaired in place: install Shakedown with install.sh from a clone of the repository.');
    else if (repairable(checks)) console.log('After the user agrees, run: node <skill-dir>/scripts/doctor.mjs --fix');
    for (const check of checks) if (!check.ok && check.advice) console.log(check.advice);
  }
  if (!passed(checks, 'installs')) console.log('Remove each dangling link, or rerun the installer that created it.');
  if (checks.every(check => check.ok)) console.log('All checks passed.');
  else if (ok) console.log('Required checks passed; see the warnings above.');
  return ok;
}

if (isEntrypoint(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--fix')) {
    console.error('doctor: usage: node <skill-dir>/scripts/doctor.mjs [--fix]');
    process.exitCode = 1;
  } else {
    let checks = runChecks();
    if (args.includes('--fix') && !requiredPassed(checks)) { fix(checks); checks = runChecks(); }
    process.exitCode = report(checks) ? 0 : 1;
  }
}
