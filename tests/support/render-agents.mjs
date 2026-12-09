// Renders the committed role agent copies from skill/shakedown/templates/agents.
// Run `node tests/support/render-agents.mjs` after editing a template; tests/runtimes.test.mjs
// fails while a committed copy differs from its rendering.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderAgent } from '../../skill/shakedown/scripts/runtimes.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
export const templateDir = 'skill/shakedown/templates/agents';
// Plugin channels load role agents from these committed directories: the Claude Code plugin
// scans agents/ inside the skill, the Antigravity plugin scans agents/ at the repository root.
export const committedAgentDirs = { claude: 'skill/shakedown/agents', antigravity: 'agents' };

export function expectedAgentFiles() {
  const files = {};
  for (const name of readdirSync(join(root, templateDir)).filter(n => n.endsWith('.md')).sort()) {
    const template = readFileSync(join(root, templateDir, name), 'utf8');
    for (const [runtime, dir] of Object.entries(committedAgentDirs)) files[`${dir}/${name}`] = renderAgent(template, runtime);
  }
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, text] of Object.entries(expectedAgentFiles())) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
