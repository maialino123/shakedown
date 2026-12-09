import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { RUNTIMES, renderAgent, findBrowserBuild } from '../skill/shakedown/scripts/runtimes.mjs';
import { committedAgentDirs, expectedAgentFiles, templateDir } from './support/render-agents.mjs';

const root = resolve(import.meta.dirname, '..');
const template = name => readFileSync(join(root, templateDir, name), 'utf8');

test('runtime table names each runtime with its status and paths', () => {
  assert.deepEqual(Object.keys(RUNTIMES).sort(), ['antigravity', 'claude', 'codex', 'omp']);
  for (const id of ['claude', 'codex', 'omp']) assert.equal(RUNTIMES[id].status, 'supported', id);
  assert.equal(RUNTIMES.antigravity.status, 'experimental');
  assert.equal(RUNTIMES.antigravity.channel, 'plugin');
  assert.equal(RUNTIMES.codex.agentDirs, null);
  assert.deepEqual(RUNTIMES.antigravity.skillPaths, { project: '.agents/skills/shakedown', user: '.gemini/config/skills/shakedown' });
  assert.deepEqual(RUNTIMES.antigravity.agentDirs, { project: '.agents/agents', user: '.gemini/config/agents' });
  assert.deepEqual(RUNTIMES.antigravity.tierModels, { small: 'flash', standard: 'inherit', strong: 'pro' });
});

test('Claude Code and omp role agents keep their tools and gain the tier model', () => {
  const verifier = template('shakedown-verifier.md');
  assert.equal(renderAgent(verifier, 'claude'), verifier.replace('tier: strong', 'model: opus'));
  assert.match(renderAgent(template('shakedown-tester.md'), 'omp'), /^tools: Read, Write, Edit, Glob, Grep, Bash\nmodel: \["@task", "@default"\]$/m);
});

test('Antigravity role agents list mapped tools as YAML and stay out of the main agent picker', () => {
  const tester = renderAgent(template('shakedown-tester.md'), 'antigravity');
  assert.match(tester, /^tools:\n  - read_file\n  - write_file\n  - edit_file\n  - find_by_name\n  - list_dir\n  - grep_search\n  - run_command\nmodel: inherit\nmainAgent: false\nsubagent: true\n---\n/m);
  assert.doesNotMatch(tester, /^tier:|^tools: \S/m);
  assert.match(renderAgent(template('shakedown-verifier.md'), 'antigravity'), /^model: pro$/m);
  assert.match(renderAgent(template('shakedown-scenario.md'), 'antigravity'), /^model: flash$/m);
});

test('rendering rejects a template without a tier and a runtime without role agents', () => {
  assert.throws(() => renderAgent('---\nname: x\ntools: Read\n---\n', 'claude'), /invalid role agent template/);
  assert.throws(() => renderAgent(template('shakedown-tester.md'), 'codex'), /no role agents/);
});

test('the reported Chrome build is the one agent-browser launches', t => {
  const home = mkdtempSync(join(tmpdir(), 'shakedown-runtimes-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const add = (build, executable) => {
    const dir = join(home, '.agent-browser/browsers', build);
    mkdirSync(dir, { recursive: true });
    if (executable) {
      mkdirSync(dirname(join(dir, executable)), { recursive: true });
      writeFileSync(join(dir, executable), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
  };
  assert.equal(findBrowserBuild(home), null);
  add('chrome-153.0.8010.36', 'chrome');
  add('chrome-158.0.8127.88', 'chrome-linux64/chrome');
  add('chrome-170.0.0.0', null);
  assert.equal(findBrowserBuild(home), 'chrome-158.0.8127.88');
  // agent-browser sorts directory names as strings, so chrome-99 comes before chrome-158.
  add('chrome-99.0.0.0', 'chrome');
  assert.equal(findBrowserBuild(home), 'chrome-99.0.0.0');
});

test('committed role agents equal their rendering', () => {
  const expected = expectedAgentFiles();
  for (const dir of Object.values(committedAgentDirs)) {
    const actual = readdirSync(join(root, dir)).filter(name => name.endsWith('.md')).sort();
    const wanted = Object.keys(expected).filter(path => path.startsWith(`${dir}/`)).map(path => path.slice(dir.length + 1)).sort();
    assert.deepEqual(actual, wanted, dir);
  }
  for (const [path, text] of Object.entries(expected)) {
    assert.equal(readFileSync(join(root, path), 'utf8'), text, `${path} is stale; run node tests/support/render-agents.mjs`);
  }
});

test('SKILL.md accepts installer and plugin role agent names', () => {
  const skill = readFileSync(join(root, 'skill/shakedown/SKILL.md'), 'utf8');
  assert.match(skill, /`shakedown:shakedown-tester`/);
  assert.match(skill, /either form is that role agent/);
});
