import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

test('retired machinery is absent and retained tests remain', () => {
  for (const path of ['adapters', 'benchmark', 'eval', 'fixture/render.mjs', 'skill/shakedown-scope', 'skill/shakedown/scripts/tp.mjs']) assert.equal(existsSync(new URL('../' + path, import.meta.url)), false, path);
  for (const path of ['fixture.test.mjs', 'measure.test.mjs', 'vision-compare.test.mjs', 'vision-crop.test.mjs']) assert.equal(existsSync(new URL(path, import.meta.url)), true, path);
});

test('shipped references and relative module imports resolve', () => {
  const root = fileURLToPath(new URL('../skill/shakedown/', import.meta.url));
  function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(item =>
      item.name === 'node_modules' ? [] : item.isDirectory() ? walk(join(dir, item.name)) : [join(dir, item.name)]);
  }
  for (const file of walk(root)) {
    if (!/\.(?:md|mjs)$/.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /(?:\bak-agentkit\b|\bak-cook\b|from ['"]\.\/(?:tp|daemon|source-anchor|command-policy)\.mjs)/i, file);
    if (file.endsWith('.mjs')) {
      for (const match of text.matchAll(/(?:from\s*|import\s*)['"](\.{1,2}\/[^'"]+)['"]/g))
        assert.ok(existsSync(resolve(dirname(file), match[1])), `${file}: ${match[1]}`);
    } else {
      for (const match of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
        if (/^(?:https?:|mailto:)/.test(match[1])) continue;
        assert.ok(existsSync(resolve(dirname(file), match[1])), `${file}: ${match[1]}`);
      }
    }
  }
});
