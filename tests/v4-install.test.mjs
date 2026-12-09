import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync, readdirSync, existsSync, readlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('../skill/shakedown/package.json', import.meta.url)));
const installer = readFileSync(new URL('../install.sh', import.meta.url), 'utf8');
test('installer pins local browser without Playwright', () => {
  assert.equal(pkg.dependencies['agent-browser'], '0.45.0');
  assert.equal(pkg.dependencies.playwright, undefined);
  assert.match(installer, /--user/);
  assert.match(installer, /scripts\/ab/);
});

test('unowned canonical installation is protected in both scopes', () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown install '));
  try {
    const home = join(root, 'home');
    const project = join(root, 'project');
    mkdirSync(home); mkdirSync(project);
    const installerPath = fileURLToPath(new URL('../install.sh', import.meta.url));
    for (const [target, args] of [[project, [project]], [home, ['--user']]]) {
      const skill = join(target, '.agents', 'skills', 'shakedown');
      mkdirSync(skill, { recursive: true });
      const marker = join(skill, 'SKILL.md');
      writeFileSync(marker, 'unowned content\n');
      const result = spawnSync('bash', [installerPath, ...args], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
      assert.equal(result.status, 2, result.stderr);
      assert.equal(readFileSync(marker, 'utf8'), 'unowned content\n');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('an older Testpilot install is reported and left in place', () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown previous '));
  try {
    const home = join(root, 'home'), project = join(root, 'project');
    mkdirSync(home); mkdirSync(project);
    const previous = join(project, '.agents/skills/testpilot');
    mkdirSync(previous, { recursive: true }); writeFileSync(join(previous, 'SKILL.md'), 'previous\n');
    // An unowned canonical stops the install before provisioning; the notice comes first.
    mkdirSync(join(project, '.agents/skills/shakedown')); writeFileSync(join(project, '.agents/skills/shakedown/SKILL.md'), 'unowned\n');
    const result = spawnSync('bash', [fileURLToPath(new URL('../install.sh', import.meta.url)), project], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout.split('\n').filter(line => line.startsWith('Notice: an older Testpilot install')).length, 1, result.stdout);
    assert.equal(readFileSync(join(previous, 'SKILL.md'), 'utf8'), 'previous\n');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('unsupported Node and symlink targets fail before writes', () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown input '));
  try {
    const home = join(root, 'home'), project = join(root, 'project'), alias = join(root, 'alias');
    mkdirSync(home); mkdirSync(project); symlinkSync(project, alias);
    const installerPath = fileURLToPath(new URL('../install.sh', import.meta.url));
    const linkResult = spawnSync('bash', [installerPath, alias], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    assert.equal(linkResult.status, 1);
    assert.match(linkResult.stderr, /existing real directory/);
    const hook = join(root, 'node20.cjs');
    writeFileSync(hook, `Object.defineProperty(process.versions, 'node', { value: '20.0.0' });\n`);
    const versionResult = spawnSync('bash', [installerPath, project], { env: { ...process.env, HOME: home, NODE_OPTIONS: `--require="${hook}"` }, encoding: 'utf8' });
    assert.equal(versionResult.status, 1);
    assert.match(versionResult.stderr, /Node 22/);
    assert.equal(existsSync(join(project, '.agents')), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('upgrade and conflict preflight are atomic in both scopes', { timeout: 120000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown upgrade '));
  const digest = text => createHash('sha256').update(text).digest('hex');
  try {
    const home = join(root, 'home'), project = join(root, 'project');
    mkdirSync(home); mkdirSync(project);
    mkdirSync(join(home, '.gemini/config'), { recursive: true });
    const browser = join(home, '.agent-browser/browsers/chrome-158.0.8127.88/chrome');
    mkdirSync(join(home, '.agent-browser/browsers/chrome-158.0.8127.88'), { recursive: true });
    writeFileSync(browser, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const installerPath = fileURLToPath(new URL('../install.sh', import.meta.url));
    for (const [target, args] of [[project, [project]], [home, ['--user']]]) {
      const canonical = join(target, '.agents/skills/shakedown');
      const link = join(target, '.claude/skills/shakedown');
      const adapter = join(target, '.claude/agents/shakedown-tester.md');
      mkdirSync(canonical, { recursive: true });
      mkdirSync(join(target, '.claude/skills'), { recursive: true });
      mkdirSync(join(target, '.claude/agents'), { recursive: true });
      writeFileSync(join(canonical, 'SKILL.md'), 'previous\n');
      writeFileSync(adapter, 'owned adapter\n');
      symlinkSync(canonical, link);
      writeFileSync(join(canonical, 'install-stamp.json'), JSON.stringify({
        version: 2, canonical: { 'SKILL.md': digest('previous\n') },
        outputs: { '.claude/skills/shakedown': `symlink:${canonical}`, '.claude/agents/shakedown-tester.md': `file:${digest('owned adapter\n')}` }
      }));
      const call = (...extra) => spawnSync('bash', [installerPath, ...args, ...extra], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
      for (const extra of ['evals/local.json', 'scripts/tests/local.json']) {
        const path = join(canonical, extra);
        mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, 'user data');
        assert.equal(call().status, 2);
        assert.equal(readFileSync(path, 'utf8'), 'user data');
        rmSync(join(canonical, extra.split('/')[0]), { recursive: true });
      }
      writeFileSync(join(canonical, 'SKILL.md'), 'edited canonical\n');
      assert.equal(call().status, 2);
      writeFileSync(join(canonical, 'SKILL.md'), 'previous\n');
      rmSync(link); symlinkSync(root, link);
      assert.equal(call().status, 2);
      assert.equal(readlinkSync(link), root);
      assert.equal(readFileSync(join(canonical, 'SKILL.md'), 'utf8'), 'previous\n');
      rmSync(link); symlinkSync(canonical, link);
      writeFileSync(adapter, 'edited adapter\n');
      const rejected = call();
      assert.equal(rejected.status, 2, rejected.stderr);
      assert.equal(readFileSync(join(canonical, 'SKILL.md'), 'utf8'), 'previous\n');
      assert.equal(readlinkSync(link), canonical);
      assert.equal(readFileSync(adapter, 'utf8'), 'edited adapter\n');
      const upgraded = call('--force');
      assert.equal(upgraded.status, 0, upgraded.stderr);
      assert.match(upgraded.stdout, /shakedown installed/);
      // The owned adapter path is now the rendered Claude tester role agent.
      const ompAgents = join(target, target === home ? '.omp/agent/agents' : '.omp/agents');
      for (const role of ['scenario', 'tester', 'verifier', 'planner']) {
        for (const dir of [join(target, '.claude/agents'), ompAgents]) {
          const text = readFileSync(join(dir, `shakedown-${role}.md`), 'utf8');
          assert.match(text, new RegExp(`^name: shakedown-${role}$`, 'm'));
          assert.doesNotMatch(text, /^tier:|WebSearch|WebFetch|Task/m);
        }
      }
      assert.match(readFileSync(adapter, 'utf8'), /^model: sonnet$/m);
      assert.match(readFileSync(join(ompAgents, 'shakedown-verifier.md'), 'utf8'), /^tools: Read, Glob, Grep\nmodel: \["@slow", "@default"\]$/m);
      // Antigravity, written only because ~/.gemini/config is a real directory here: a project
      // install reuses the canonical .agents/skills copy; a user install links
      // ~/.gemini/config/skills/shakedown. Role agents use Antigravity tool names and models.
      const agyAgents = join(target, target === home ? '.gemini/config/agents' : '.agents/agents');
      for (const role of ['scenario', 'tester', 'verifier', 'planner']) {
        const text = readFileSync(join(agyAgents, `shakedown-${role}.md`), 'utf8');
        assert.match(text, new RegExp(`^name: shakedown-${role}$`, 'm'));
        assert.match(text, /^subagent: true$/m);
        assert.doesNotMatch(text, /^tier:/m);
      }
      assert.match(readFileSync(join(agyAgents, 'shakedown-verifier.md'), 'utf8'), /^model: pro$/m);
      // The installer links to the resolved target; tmpdir() itself can sit behind a symlink.
      if (target === home) assert.equal(readlinkSync(join(home, '.gemini/config/skills/shakedown')), join(realpathSync(home), '.agents/skills/shakedown'));
      else assert.equal(existsSync(join(project, '.gemini')), false);
      assert.match(upgraded.stdout, /Antigravity \(experimental; symlink discovery unverified\)/);
      assert.doesNotMatch(upgraded.stdout, /Antigravity paths skipped/);
      const backup = readdirSync(target).find(name => name.startsWith('.shakedown-backup-'));
      assert.ok(backup);
      assert.equal(readFileSync(join(target, backup, '.claude__agents__shakedown-tester.md'), 'utf8'), 'edited adapter\n');
      const repeated = call();
      assert.equal(repeated.status, 0, repeated.stderr);
      assert.match(repeated.stdout, /Skipped npm ci/);
      assert.match(repeated.stdout, /Skipped browser install/);
      const ompTester = join(ompAgents, 'shakedown-tester.md');
      writeFileSync(ompTester, 'user edit\n');
      assert.equal(call().status, 2);
      assert.equal(readFileSync(ompTester, 'utf8'), 'user edit\n');
      rmSync(ompTester);
      const restored = call();
      assert.equal(restored.status, 0, restored.stderr);
      assert.match(readFileSync(ompTester, 'utf8'), /^model: \["@task", "@default"\]$/m);
      rmSync(join(canonical, 'node_modules/ajv'), { recursive: true });
      const repaired = call();
      assert.equal(repaired.status, 0, repaired.stderr);
      assert.doesNotMatch(repaired.stdout, /Skipped npm ci/);
      assert.match(repaired.stdout, /Skipped browser install/);
      assert.ok(existsSync(join(canonical, 'node_modules/ajv/package.json')));
      if (target === project) {
        rmSync(browser);
        const hook = join(root, 'fake-browser-install.cjs');
        writeFileSync(hook, `const cp = require('node:child_process'); const original = cp.spawnSync; cp.spawnSync = function (cmd, args, opts) { if (String(cmd).endsWith('/scripts/ab') && args[0] === 'install') { const fs = require('node:fs'); const path = require('node:path').join(process.env.HOME, '.agent-browser/browsers/chrome-158.0.8127.88/chrome'); fs.writeFileSync(path, '#!/bin/sh\\nexit 0\\n', {mode:0o755}); console.log('simulated browser install'); return {status:0}; } return original.apply(this, arguments); }; require('node:module').syncBuiltinESMExports();\n`);
        const repairedBrowser = spawnSync('bash', [installerPath, ...args], { env: { ...process.env, HOME: home, NODE_OPTIONS: `--require="${hook}"` }, encoding: 'utf8' });
        assert.equal(repairedBrowser.status, 0, repairedBrowser.stderr);
        assert.match(repairedBrowser.stdout, /Skipped npm ci/);
        assert.match(repairedBrowser.stdout, /simulated browser install/);
        assert.ok(existsSync(browser));
      }
      if (target === home) {
        const omp = join(home, '.omp/agent/skills/shakedown');
        rmSync(link); rmSync(omp);
        const priorStamp = readFileSync(join(canonical, 'install-stamp.json'), 'utf8');
        const hook = join(root, 'fail-activation.cjs');
        writeFileSync(hook, `const fs = require('node:fs'); const original = fs.symlinkSync; fs.symlinkSync = function (target, path, ...rest) { if (String(path).includes('/.omp/agent/skills/shakedown')) throw new Error('injected activation failure'); return original.call(this, target, path, ...rest); }; require('node:module').syncBuiltinESMExports();\n`);
        const failed = spawnSync('bash', [installerPath, ...args], { env: { ...process.env, HOME: home, NODE_OPTIONS: `--require="${hook}"` }, encoding: 'utf8' });
        assert.equal(failed.status, 1, failed.stderr);
        assert.match(failed.stderr, /injected activation failure/);
        assert.equal(existsSync(link), false);
        assert.equal(existsSync(omp), false);
        assert.equal(readFileSync(join(canonical, 'install-stamp.json'), 'utf8'), priorStamp);
      }
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('Antigravity paths are skipped without a real ~/.gemini/config', { timeout: 180000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown antigravity '));
  try {
    const home = join(root, 'home'), project = join(root, 'project'), real = join(root, 'real-gemini');
    mkdirSync(home); mkdirSync(project); mkdirSync(real);
    const browser = join(home, '.agent-browser/browsers/chrome-158.0.8127.88/chrome');
    mkdirSync(join(home, '.agent-browser/browsers/chrome-158.0.8127.88'), { recursive: true });
    writeFileSync(browser, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const installerPath = fileURLToPath(new URL('../install.sh', import.meta.url));
    const call = (...args) => spawnSync('bash', [installerPath, ...args], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    // A dotfiles-style ~/.gemini symlink is not a real directory: nothing is written through it.
    mkdirSync(join(real, 'config'), { recursive: true });
    symlinkSync(real, join(home, '.gemini'));
    const linked = call(project);
    assert.equal(linked.status, 0, linked.stderr);
    assert.match(linked.stdout, /Notice: Antigravity paths skipped/);
    assert.equal(existsSync(join(project, '.agents/agents')), false);
    assert.deepEqual(readdirSync(join(real, 'config')), []);
    // Without ~/.gemini a user install creates nothing there and still serves other runtimes.
    rmSync(join(home, '.gemini'));
    const missing = call('--user');
    assert.equal(missing.status, 0, missing.stderr);
    assert.match(missing.stdout, /Notice: Antigravity paths skipped/);
    assert.equal(existsSync(join(home, '.gemini')), false);
    assert.equal(existsSync(join(home, '.claude/skills/shakedown')), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a symlinked Antigravity skills or agents directory skips Antigravity and installs the rest', { timeout: 240000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown antigravity parents '));
  try {
    const home = join(root, 'home'), project = join(root, 'project'), elsewhere = join(root, 'elsewhere');
    mkdirSync(home); mkdirSync(project); mkdirSync(elsewhere);
    mkdirSync(join(home, '.gemini/config'), { recursive: true });
    const browser = join(home, '.agent-browser/browsers/chrome-158.0.8127.88/chrome');
    mkdirSync(join(home, '.agent-browser/browsers/chrome-158.0.8127.88'), { recursive: true });
    writeFileSync(browser, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const installerPath = fileURLToPath(new URL('../install.sh', import.meta.url));
    const call = (...args) => spawnSync('bash', [installerPath, ...args], { env: { ...process.env, HOME: home }, encoding: 'utf8' });
    // Every entry below a directory, without following links, so a write through a link shows up
    // in the link target's own listing instead.
    const listing = dir => readdirSync(dir, { recursive: true }).sort();
    const expectSkipped = (result, target) => {
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /shakedown installed/);
      assert.match(result.stdout, /Notice: Antigravity paths skipped/);
      assert.doesNotMatch(result.stdout, /Antigravity \(experimental/);
      assert.equal(readlinkSync(join(target, '.claude/skills/shakedown')), join(realpathSync(target), '.agents/skills/shakedown'));
      assert.match(readFileSync(join(target, '.claude/agents/shakedown-tester.md'), 'utf8'), /^name: shakedown-tester$/m);
    };
    for (const name of ['skills', 'agents']) {
      const outside = join(elsewhere, name), linked = join(home, '.gemini/config', name);
      mkdirSync(outside); symlinkSync(outside, linked);
      const before = listing(join(home, '.gemini'));
      expectSkipped(call('--user'), home);
      assert.deepEqual(listing(join(home, '.gemini')), before, `nothing is written under ~/.gemini with ${name} linked`);
      assert.deepEqual(readdirSync(outside), [], `nothing is written through the ${name} link`);
      rmSync(linked);
    }
    // In a project the Antigravity role agents go to .agents/agents; a link there is skipped too.
    const projectAgents = join(elsewhere, 'project-agents');
    mkdirSync(projectAgents); mkdirSync(join(project, '.agents')); symlinkSync(projectAgents, join(project, '.agents/agents'));
    expectSkipped(call(project), project);
    assert.deepEqual(readdirSync(projectAgents), []);
    assert.deepEqual(listing(join(home, '.gemini')), ['config']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('provision failure leaves no active package', () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown failure '));
  try {
    const home = join(root, 'home'), project = join(root, 'project'), bin = join(root, 'bin');
    mkdirSync(home); mkdirSync(project); mkdirSync(bin);
    writeFileSync(join(bin, 'npm'), '#!/bin/sh\nexit 42\n', { mode: 0o755 });
    const result = spawnSync('bash', [fileURLToPath(new URL('../install.sh', import.meta.url)), project], {
      env: { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}` }, encoding: 'utf8'
    });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /dependency provisioning failed/);
    assert.equal(existsSync(join(project, '.agents/skills/shakedown')), false);
    assert.equal(existsSync(join(project, '.claude/skills/shakedown')), false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('edits during provisioning are protected or persistently backed up with force', { timeout: 120000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown concurrent '));
  try {
    const home = join(root, 'home'), project = join(root, 'project');
    mkdirSync(home); mkdirSync(project);
    const canonical = join(project, '.agents/skills/shakedown');
    const adapter = join(project, '.claude/agents/shakedown-tester.md');
    mkdirSync(canonical, { recursive: true }); mkdirSync(join(project, '.claude/agents'), { recursive: true });
    const digest = value => createHash('sha256').update(value).digest('hex');
    writeFileSync(join(canonical, 'SKILL.md'), 'original');
    writeFileSync(adapter, 'original adapter');
    writeFileSync(join(canonical, 'install-stamp.json'), JSON.stringify({ version: 2, canonical: { 'SKILL.md': digest('original') }, outputs: { '.claude/agents/shakedown-tester.md': `file:${digest('original adapter')}` } }));
    const browser = join(home, '.agent-browser/browsers/chrome-158.0.8127.88/chrome');
    mkdirSync(join(home, '.agent-browser/browsers/chrome-158.0.8127.88'), { recursive: true });
    writeFileSync(browser, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    const hook = join(root, 'edit-during-npm.cjs');
    writeFileSync(hook, `const cp=require('node:child_process'); const original=cp.spawnSync; cp.spawnSync=function(cmd,args,opts){ const result=original.apply(this,arguments); if(cmd==='npm' && args[0]==='ci' && result.status===0) require('node:fs').writeFileSync(process.env.EDIT_TARGET,'concurrent edit'); return result; }; require('node:module').syncBuiltinESMExports();`);
    const call = (...args) => spawnSync('bash', [fileURLToPath(new URL('../install.sh', import.meta.url)), project, ...args], { encoding: 'utf8', env: { ...process.env, HOME: home, EDIT_TARGET: adapter, NODE_OPTIONS: `--require="${hook}"` } });
    const rejected = call(); assert.equal(rejected.status, 2, rejected.stderr);
    assert.equal(readFileSync(adapter, 'utf8'), 'concurrent edit');
    assert.equal(readFileSync(join(canonical, 'SKILL.md'), 'utf8'), 'original');
    writeFileSync(adapter, 'original adapter');
    const forced = call('--force'); assert.equal(forced.status, 0, forced.stderr);
    const backup = readdirSync(project).find(name => name.startsWith('.shakedown-backup-'));
    assert.ok(backup);
    assert.equal(readFileSync(join(project, backup, '.claude__agents__shakedown-tester.md'), 'utf8'), 'concurrent edit');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('installer accepts the newest installed Chrome for Testing build', { timeout: 120000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'shakedown browser build '));
  try {
    const home = join(root, 'home'), project = join(root, 'project');
    mkdirSync(home); mkdirSync(project);
    const cache = join(home, '.agent-browser/browsers');
    // agent-browser launches the first chrome-* directory in descending name order; a build
    // without an executable is not usable, so the newest usable one here is 160.
    for (const [build, usable] of [['chrome-153.0.8010.36', true], ['chrome-160.0.0.0', true], ['chrome-170.0.0.0', false]]) {
      mkdirSync(join(cache, build), { recursive: true });
      if (usable) writeFileSync(join(cache, build, 'chrome'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
    // Never download a real browser here: stand in for `scripts/ab install` and record the call.
    const hook = join(root, 'no-browser-install.cjs');
    writeFileSync(hook, `const cp = require('node:child_process'); const original = cp.spawnSync; cp.spawnSync = function (cmd, args) { if (String(cmd).endsWith('/scripts/ab') && args[0] === 'install') { console.log('unexpected browser install'); return { status: 0 }; } return original.apply(this, arguments); }; require('node:module').syncBuiltinESMExports();\n`);
    const result = spawnSync('bash', [fileURLToPath(new URL('../install.sh', import.meta.url)), project], { env: { ...process.env, HOME: home, NODE_OPTIONS: `--require="${hook}"` }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Skipped browser install: chrome-160\.0\.0\.0/);
    assert.doesNotMatch(result.stdout, /unexpected browser install/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
