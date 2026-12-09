// The agent runtimes Shakedown knows, shared by install.sh, doctor.mjs and the tests.
// Paths are relative to the install root: the project directory, or the home directory at user scope.
import { accessSync, constants, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const RUNTIMES = {
  claude: {
    label: 'Claude Code', status: 'supported', channel: 'plugin',
    skillPaths: { project: '.claude/skills/shakedown', user: '.claude/skills/shakedown' },
    agentDirs: { project: '.claude/agents', user: '.claude/agents' },
    agentFormat: 'claude',
    tierModels: { small: 'haiku', standard: 'sonnet', strong: 'opus' },
  },
  // Codex reads the canonical copy and has no role agents; it uses generic delegation.
  codex: {
    label: 'Codex', status: 'supported', channel: 'installer',
    skillPaths: { project: '.agents/skills/shakedown', user: '.agents/skills/shakedown' },
    agentDirs: null, agentFormat: null, tierModels: null,
  },
  // omp has no standard-tier role: standard uses the built-in `task` role (omp's subagent
  // model); each list falls back to the session default when the role is unset.
  omp: {
    label: 'omp', status: 'supported', channel: 'installer',
    skillPaths: { project: '.claude/skills/shakedown', user: '.omp/agent/skills/shakedown' },
    agentDirs: { project: '.omp/agents', user: '.omp/agent/agents' },
    agentFormat: 'claude',
    tierModels: { small: '["@smol", "@default"]', standard: '["@task", "@default"]', strong: '["@slow", "@default"]' },
  },
  // Experimental until a recorded run exists. The tier-to-model mapping is inferred from
  // Antigravity's model names, not measured.
  antigravity: {
    label: 'Antigravity', status: 'experimental', channel: 'plugin',
    skillPaths: { project: '.agents/skills/shakedown', user: '.gemini/config/skills/shakedown' },
    agentDirs: { project: '.agents/agents', user: '.gemini/config/agents' },
    agentFormat: 'antigravity',
    tierModels: { small: 'flash', standard: 'inherit', strong: 'pro' },
  },
};

// Antigravity tool names for each tool a role agent template declares.
const ANTIGRAVITY_TOOLS = {
  Read: ['read_file'], Write: ['write_file'], Edit: ['edit_file'], Bash: ['run_command'],
  Glob: ['find_by_name', 'list_dir'], Grep: ['grep_search'],
};

// A template is a role agent file whose frontmatter has `tools: A, B` and `tier: <tier>`.
// Claude Code and omp keep the tools line and get `model:` in place of `tier:`; Antigravity
// needs its own tool names as a YAML list and is kept out of the main agent picker.
export function renderAgent(templateText, runtimeId) {
  const runtime = RUNTIMES[runtimeId];
  if (!runtime || !runtime.agentDirs) throw new Error(`runtime has no role agents: ${runtimeId}`);
  const front = templateText.match(/^---\n([\s\S]*?)\n---\n/);
  const tier = front?.[1].match(/^tier: (small|standard|strong)$/m)?.[1];
  const tools = front?.[1].match(/^tools: (.+)$/m)?.[1];
  if (!tier || !tools) throw new Error('invalid role agent template');
  const model = runtime.tierModels[tier];
  let head = front[1];
  if (runtime.agentFormat === 'antigravity') {
    const names = tools.split(', ').flatMap(tool => {
      if (!ANTIGRAVITY_TOOLS[tool]) throw new Error(`no Antigravity tool for ${tool}`);
      return ANTIGRAVITY_TOOLS[tool];
    });
    head = head
      .replace(/^tools: .+$/m, () => ['tools:', ...names.map(name => `  - ${name}`)].join('\n'))
      .replace(/^tier: .+$/m, () => `model: ${model}\nmainAgent: false\nsubagent: true`);
  } else {
    head = head.replace(/^tier: .+$/m, () => `model: ${model}`);
  }
  return `---\n${head}\n---\n${templateText.slice(front[0].length)}`;
}

// Executable locations inside one chrome-<version> directory, per agent-browser's layouts.
const CHROME_EXECUTABLES = [
  'chrome', 'chrome-linux64/chrome', 'chrome-win64/chrome.exe',
  'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
];

// Returns the chrome-* directory agent-browser will launch, or null. agent-browser sorts the
// directory names as strings in descending order, so this does the same rather than semver.
export function findBrowserBuild(homeDir) {
  const cache = join(homeDir, '.agent-browser', 'browsers');
  let names;
  try { names = readdirSync(cache); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; }
  for (const name of names.filter(n => n.startsWith('chrome-')).sort().reverse()) {
    for (const executable of CHROME_EXECUTABLES) {
      try { accessSync(join(cache, name, executable), constants.X_OK); return name; } catch {}
    }
  }
  return null;
}
