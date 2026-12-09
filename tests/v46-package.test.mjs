import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const project = fileURLToPath(new URL('..', import.meta.url));
const source = join(project, 'skill/shakedown');
const installer = readFileSync(join(project, 'install.sh'), 'utf8');

// Run the installer's own selection code, not a duplicate approximation or an install
// that provisions npm/browser dependencies. Check both its stamp and copy selectors.
test('installer selects the 4.6 runtime payload and excludes author material', () => {
  const selection = installer.match(/const ignored = new Set\([\s\S]*?\n}\n(?=function signature\()/);
  assert.ok(selection, 'installer tree selector must be inspectable');
  const copyFilters = [...installer.matchAll(/filter: (p => \{[^\n]+?\}) \}\s*\)/g)].map(match => match[1]);
  assert.equal(copyFilters.length, 2, 'inspect both installer copy paths');
  assert.equal(copyFilters[0], copyFilters[1], 'copy paths must use the same selector');
  const context = {
    join, relative, readdirSync,
    digest: path => createHash('sha256').update(readFileSync(path)).digest('hex'),
  };
  const { tree, accepts } = runInNewContext(`${selection[0]}\n({ tree, accepts: (source, p) => (${copyFilters[0]})(p) })`, context);
  const stamped = new Set(Object.keys(tree(source)));
  const copied = new Set();
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (!accepts(source, path)) continue;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) copied.add(relative(source, path));
      else assert.fail(`unexpected installer source entry: ${path}`);
    }
  }
  assert.equal(accepts(source, source), true);
  walk(source);
  assert.deepEqual([...copied].sort(), [...stamped].sort(), 'installer copy and stamp selections differ');
  for (const path of ['references/config.schema.json', 'references/config.md', 'scripts/config.mjs', 'scripts/runtimes.mjs', 'scripts/doctor.mjs', 'references/planner.md', 'references/plan.schema.json', 'scripts/validate-plan.mjs', 'scripts/render-plan.mjs', 'scripts/markdown-literal.mjs']) {
    assert.ok(stamped.has(path), `runtime payload missing ${path}`);
  }
  assert.match(readFileSync(join(source, 'scripts/config.mjs'), 'utf8'), /isEntrypoint\(import\.meta\.url\)/, 'config script must expose a Node CLI');
  for (const path of stamped) {
    assert.doesNotMatch(path, /^(?:tests|eval|evals|artifacts)(?:\/|$)|^scripts\/tests(?:\/|$)/, `author-only file shipped: ${path}`);
  }
  // A skill directory that holds .claude-plugin/plugin.json loads in Claude Code as a
  // skills-directory plugin, so the installed copy must not carry the plugin manifest.
  assert.equal(stamped.has('.claude-plugin/plugin.json'), false, 'plugin manifest must not ship in the installed skill');
  assert.equal(accepts(source, join(source, '.claude-plugin')), false);
  assert.equal(accepts(source, join(source, 'evals')), false);
  assert.equal(accepts(source, join(source, 'scripts/tests')), false);
});
