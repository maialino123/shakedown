import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const scripts = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(join(scripts, '../package.json'), 'utf8'));
// Stands in for the local agent-browser: prints its version and "installs" a Chrome build into HOME.
const fakeAgentBrowser = [
  '#!/bin/sh',
  'case "$1" in',
  `  --version) echo 'agent-browser ${pkg.dependencies['agent-browser']}' ;;`,
  '  install)',
  '    dir="$HOME/.agent-browser/browsers/chrome-160.0.0.0"',
  '    mkdir -p "$dir"',
  "    printf '#!/bin/sh\\nexit 0\\n' > \"$dir/chrome\"",
  '    chmod 755 "$dir/chrome" ;;',
  '  *) exit 64 ;;',
  'esac',
  '',
].join('\n');

// A skill copy with stand-ins for npm and agent-browser, a temporary HOME and a project
// directory as the working directory, so the checks and --fix run without network or a browser.
function fixture(t, { provisioned = false, browser = false, outside = false, agentBrowser = pkg.dependencies['agent-browser'] } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'shakedown-doctor-')));
  const home = join(root, 'home'), project = join(root, 'project'), bin = join(root, 'bin');
  const skill = outside ? join(root, 'opt/skills/shakedown') : join(home, 'skills/shakedown');
  const payload = join(root, 'payload/node_modules'), calls = join(root, 'npm-calls');
  mkdirSync(join(skill, 'scripts'), { recursive: true });
  mkdirSync(home, { recursive: true }); mkdirSync(project); mkdirSync(bin);
  t.after(() => { chmodSync(skill, 0o755); rmSync(root, { recursive: true, force: true }); });
  for (const name of ['doctor.mjs', 'runtimes.mjs', 'is-entrypoint.mjs', 'ab']) copyFileSync(join(scripts, name), join(skill, 'scripts', name));
  chmodSync(join(skill, 'scripts/ab'), 0o755);
  cpSync(join(scripts, '../templates/agents'), join(skill, 'templates/agents'), { recursive: true });
  const dependencies = { ...pkg.dependencies, 'agent-browser': agentBrowser };
  writeFileSync(join(skill, 'package.json'), JSON.stringify({ ...pkg, dependencies }));
  writeFileSync(join(skill, 'package-lock.json'), JSON.stringify({ packages: { '': { dependencies } } }));
  for (const [name, version] of Object.entries(dependencies)) {
    mkdirSync(join(payload, name), { recursive: true });
    writeFileSync(join(payload, name, 'package.json'), JSON.stringify({ name, version }));
  }
  mkdirSync(join(payload, '.bin'));
  writeFileSync(join(payload, '.bin/agent-browser'), fakeAgentBrowser, { mode: 0o755 });
  writeFileSync(join(bin, 'npm'), ['#!/bin/sh', `echo "$*" >> '${calls}'`, 'rm -rf node_modules', `cp -R '${payload}' node_modules`, ''].join('\n'), { mode: 0o755 });
  if (provisioned) {
    cpSync(payload, join(skill, 'node_modules'), { recursive: true });
    chmodSync(join(skill, 'node_modules/.bin/agent-browser'), 0o755);
  }
  if (browser) {
    const dir = join(home, '.agent-browser/browsers/chrome-160.0.0.0');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'chrome'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  }
  const run = (args = [], env = {}) => spawnSync(process.execPath, [join(skill, 'scripts/doctor.mjs'), ...args], {
    cwd: project, encoding: 'utf8', env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, ...env },
  });
  return { root, home, project, skill, calls, run };
}
const link = (target, path) => { mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path); };

test('a ready skill passes, names the Chrome build and lists each install once with home-relative paths', t => {
  const { root, home, project, skill, run } = fixture(t, { provisioned: true, browser: true });
  link(skill, join(home, '.claude/skills/shakedown'));
  // The installer's project layout: one copy that Codex and Antigravity read directly and that
  // Claude Code and omp reach through a link, plus Claude Code role agents.
  mkdirSync(join(project, '.agents/skills/shakedown'), { recursive: true });
  link(join(project, '.agents/skills/shakedown'), join(project, '.claude/skills/shakedown'));
  mkdirSync(join(project, '.claude/agents'), { recursive: true });
  writeFileSync(join(project, '.claude/agents/shakedown-tester.md'), '');
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^shakedown doctor: ~\/skills\/shakedown$/m);
  assert.match(result.stdout, /^ok\s+browser: chrome-160\.0\.0\.0$/m);
  assert.match(result.stdout, /^ok\s+wrapper: agent-browser 0\.45\.0$/m);
  assert.match(result.stdout, /^ok\s+installs: 2 copies$/m);
  assert.match(result.stdout, /^ {6}- ~\/skills\/shakedown, user scope: Claude Code$/m);
  // The denominator is the number of role agent templates the skill copy ships.
  const templates = readdirSync(join(skill, 'templates/agents')).filter(name => name.endsWith('.md')).length;
  assert.match(result.stdout, new RegExp(`^ {6}- <project>\\/\\.agents\\/skills\\/shakedown, project scope: Claude Code, Codex, omp, Antigravity \\(experimental\\); role agents Claude Code 1\\/${templates}$`, 'm'));
  assert.doesNotMatch(result.stdout, /\.claude\/skills\/shakedown/, 'a linked copy is listed once, at its resolved path');
  assert.match(result.stdout, /^All checks passed\.$/m);
  assert.ok(!result.stdout.includes(root), 'output must not reveal an absolute path');
});

test('missing pieces fail with a consent-gated fix hint, name the unusable Chrome directory and install nothing', t => {
  const { home, calls, run } = fixture(t);
  mkdirSync(join(home, '.agent-browser/browsers/chrome-170.0.0.0'), { recursive: true });
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^FAIL\s+dependencies: missing agent-browser$/m);
  assert.match(result.stdout, /^FAIL\s+browser: no Chrome executable in ~\/\.agent-browser\/browsers\/chrome-170\.0\.0\.0$/m);
  assert.match(result.stdout, /^After the user agrees, run: node <skill-dir>\/scripts\/doctor\.mjs --fix$/m);
  assert.equal(existsSync(calls), false);
});

test('an unreadable browser cache fails the browser check and the other checks still report', { skip: process.getuid?.() === 0 && 'root can read any directory' }, t => {
  const { root, home, run } = fixture(t, { provisioned: true, browser: true });
  const cache = join(home, '.agent-browser/browsers');
  chmodSync(cache, 0o000);
  let result, fixed;
  try { result = run(); fixed = run(['--fix']); } finally { chmodSync(cache, 0o755); }
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /^FAIL\s+browser: cannot read ~\/\.agent-browser\/browsers \(EACCES\)$/m);
  for (const id of ['node', 'lockfile', 'dependencies', 'wrapper']) assert.match(result.stdout, new RegExp(`^(ok|FAIL)\\s+${id}: `, 'm'), id);
  for (const id of ['writable', 'installs']) assert.match(result.stdout, new RegExp(`^(ok|warn)\\s+${id}: `, 'm'), id);
  assert.doesNotMatch(result.stderr, /^\s+at /m, 'no stack trace');
  assert.ok(!result.stdout.includes(root), 'output must not reveal an absolute path');
  // A permission problem is out of reach for --fix: no --fix hint, advice on the permissions instead.
  assert.doesNotMatch(result.stdout, /--fix/, 'no --fix hint for a cache that cannot be read');
  assert.match(result.stdout, /^Fix the permissions of ~\/\.agent-browser\/browsers so your user can read it, then run this check again\.$/m);
  assert.equal(fixed.status, 1, fixed.stdout + fixed.stderr);
  assert.doesNotMatch(fixed.stderr, /scripts\/ab install/, '--fix must not try to install the browser');
});

test('an unsupported Node fails the node check', t => {
  const { root, run } = fixture(t, { provisioned: true, browser: true });
  const hook = join(root, 'node20.cjs');
  writeFileSync(hook, `Object.defineProperty(process.versions, 'node', { value: '20.0.0' });\n`);
  const result = run([], { NODE_OPTIONS: `--require="${hook}"` });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^FAIL\s+node: 20\.0\.0; Node 22 or newer is required$/m);
});

test('--fix installs dependencies in place and the browser, then passes and releases its lock', t => {
  const { home, skill, calls, run } = fixture(t);
  const result = run(['--fix']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(readFileSync(calls, 'utf8'), 'ci\n');
  assert.ok(existsSync(join(skill, 'node_modules/agent-browser/package.json')));
  assert.ok(existsSync(join(home, '.agent-browser/browsers/chrome-160.0.0.0/chrome')));
  assert.equal(existsSync(join(skill, '.doctor-lock')), false);
  assert.match(result.stdout, /^All checks passed\.$/m);
});

test('--fix leaves passing dependencies alone and only installs the browser', t => {
  const { home, calls, run } = fixture(t, { provisioned: true });
  const result = run(['--fix']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(existsSync(calls), false, 'npm ci must not run when dependencies pass');
  assert.ok(existsSync(join(home, '.agent-browser/browsers/chrome-160.0.0.0/chrome')));
});

test('a copy that does not pin agent-browser 0.45.0 fails and --fix refuses to install from it', t => {
  const { calls, run } = fixture(t, { agentBrowser: '0.44.0' });
  const result = run(['--fix']);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /^FAIL\s+lockfile: package\.json does not pin agent-browser 0\.45\.0$/m);
  assert.match(result.stderr, /install\.sh/);
  assert.equal(existsSync(calls), false);
});

test('a second --fix on the same copy stops while the lock is held', t => {
  const { skill, calls, run } = fixture(t);
  mkdirSync(join(skill, '.doctor-lock'));
  const result = run(['--fix']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /another doctor --fix is running/);
  assert.equal(existsSync(calls), false);
  assert.ok(existsSync(join(skill, '.doctor-lock')), 'the lock of the other run stays in place');
});

test('--fix on a read-only skill points at install.sh and installs nothing', { skip: process.getuid?.() === 0 && 'root can write any directory' }, t => {
  const { home, skill, calls, run } = fixture(t);
  chmodSync(skill, 0o555);
  const result = run(['--fix']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /install\.sh/);
  assert.match(result.stdout, /^warn {2}writable: skill directory is not writable$/m);
  assert.equal(existsSync(calls), false);
  assert.equal(existsSync(join(home, '.agent-browser')), false);
});

test('a dangling skill link warns in the installs check without failing doctor', t => {
  const { root, home, run } = fixture(t, { provisioned: true, browser: true });
  link(join(root, 'removed-skill'), join(home, '.claude/skills/shakedown'));
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^warn {2}installs: dangling link ~\/\.claude\/skills\/shakedown$/m);
  assert.match(result.stdout, /^Remove each dangling link, or rerun the installer that created it\.$/m);
  assert.match(result.stdout, /^Required checks passed; see the warnings above\.$/m);
  assert.doesNotMatch(result.stdout, /^All checks passed\.$/m);
});

test('a dangling link left by another runtime warns and doctor still exits 0', t => {
  const { root, home, run } = fixture(t, { provisioned: true, browser: true });
  link(join(root, 'removed-skill'), join(home, '.omp/agent/skills/shakedown'));
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^warn {2}installs: dangling link ~\/\.omp\/agent\/skills\/shakedown$/m);
  for (const id of ['node', 'lockfile', 'dependencies', 'wrapper', 'browser', 'writable']) assert.match(result.stdout, new RegExp(`^ok {4}${id}: `, 'm'), id);
  assert.doesNotMatch(result.stdout, /^FAIL/m);
  assert.match(result.stdout, /^Required checks passed; see the warnings above\.$/m);
});

test('a read-only skill that is otherwise ready warns about writable and exits 0', { skip: process.getuid?.() === 0 && 'root can write any directory' }, t => {
  const { root, skill, calls, run } = fixture(t, { provisioned: true, browser: true });
  chmodSync(skill, 0o555);
  const result = run(), fixed = run(['--fix']);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^warn {2}writable: skill directory is not writable$/m);
  assert.doesNotMatch(result.stdout, /^FAIL/m);
  assert.match(result.stdout, /^Required checks passed; see the warnings above\.$/m);
  assert.ok(!result.stdout.includes(root), 'output must not reveal an absolute path');
  // Nothing required is missing, so --fix has nothing to repair and does not refuse.
  assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
  assert.doesNotMatch(fixed.stderr, /install\.sh/);
  assert.equal(existsSync(calls), false);
});

test('a skill directory outside HOME prints in short form', t => {
  const { root, run } = fixture(t, { provisioned: true, browser: true, outside: true });
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^shakedown doctor: …\/skills\/shakedown$/m);
  assert.ok(!result.stdout.includes(root), 'output must not reveal an absolute path');
});
