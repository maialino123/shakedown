import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const json = p => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

// Read the identity of a skill from its SKILL.md frontmatter.
function skillFrontmatter(dir) {
  const text = readFileSync(resolve(root, dir, 'SKILL.md'), 'utf8');
  return {
    name: text.match(/^name: (.+)$/m)?.[1],
    version: text.match(/^  version: "([^"]+)"$/m)?.[1],
  };
}

test('the Claude Code marketplace points at the shakedown skill', () => {
  const market = json('.claude-plugin/marketplace.json');
  assert.equal(market.name, 'shakedown');
  assert.match(market.owner?.name ?? '', /\S/);
  assert.match(market.description ?? '', /\S/);
  const entries = (market.plugins ?? []).filter(plugin => plugin.name === 'shakedown');
  assert.equal(entries.length, 1, 'exactly one marketplace entry is named shakedown');
  const [entry] = entries;
  assert.equal(entry.source, './skill/shakedown');
  const dir = resolve(root, entry.source);
  assert.ok(dir.startsWith(root + '/'), 'plugin source must stay inside the repository');
  assert.ok(statSync(dir).isDirectory(), 'plugin source must be a directory');
  assert.equal(skillFrontmatter(entry.source).name, 'shakedown');
  // plugin.json is the single version source; a marketplace version, if ever added, must agree.
  if ('version' in entry) assert.equal(entry.version, skillFrontmatter(entry.source).version);
});

test('the shakedown plugin manifest matches the skill version and keeps default component scans', () => {
  const plugin = json('skill/shakedown/.claude-plugin/plugin.json');
  assert.equal(plugin.name, 'shakedown');
  assert.equal(plugin.version, skillFrontmatter('skill/shakedown').version);
  assert.equal(plugin.license, 'MIT');
  for (const key of ['skills', 'agents', 'commands']) {
    assert.equal(key in plugin, false,
      `${key}: an agents key replaces the default agents/ scan, and a skills key drops the single root SKILL.md mode`);
  }
  assert.ok(existsSync(resolve(root, 'skill/shakedown/agents/shakedown-tester.md')));
});

test('the mapping kit plugin no longer carries the Testpilot name', () => {
  const kit = json('kit/.claude-plugin/plugin.json');
  // A name other than shakedown keeps `--plugin-dir kit` from replacing an installed shakedown plugin.
  assert.equal(kit.name, 'shakedown-kit');
  assert.doesNotMatch(JSON.stringify(kit), /testpilot/i);
  assert.equal(kit.version, skillFrontmatter('kit/skills/understand').version);
});
