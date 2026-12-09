import { lstatSync, realpathSync, statSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { isEntrypoint } from './is-entrypoint.mjs';

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const configError = value => {
  const check = (item, allowed, path) => {
    if (!object(item)) return `${path}: must be an object`;
    if (Object.keys(item).some(key => !allowed.includes(key))) return `${path}: unknown key`;
    return null;
  };
  let error = check(value, ['preset', 'delegation', 'verify', 'roles'], 'config');
  if (error) return error;
  if ('preset' in value && !['economy', 'balanced'].includes(value.preset)) return 'preset: must be economy or balanced';
  if ('delegation' in value && !['auto', 'off'].includes(value.delegation)) return 'delegation: must be auto or off';
  if ('verify' in value && !['auto', 'off'].includes(value.verify)) return 'verify: must be auto or off';
  if ('roles' in value) {
    error = check(value.roles, ['tester', 'scenario', 'verifier'], 'roles');
    if (error) return error;
    for (const name of ['tester', 'scenario', 'verifier']) if (Object.hasOwn(value.roles, name)) {
      const path = `roles.${name}`, role = value.roles[name];
      error = check(role, ['model', 'agent'], path);
      if (error) return error;
      for (const field of ['model', 'agent']) if (Object.hasOwn(role, field) && !nonblank(role[field])) return `${path}.${field}: must be a nonblank string`;
    }
  }
  return null;
};
const nonblank = value => typeof value === 'string' && /\S/.test(value);
export function validateConfig(value) { return configError(value) === null; }
export function resolveConfig(value, overrides = {}) {
  const error = configError(value);
  if (error) throw new Error(error);
  for (const model of [overrides.testerModel, overrides.scenarioModel, overrides.verifierModel]) if (model !== undefined && !nonblank(model)) throw new Error('model must be a nonblank string');
  const preset = value.preset ?? 'economy';
  return { preset, delegation: value.delegation ?? 'auto', verify: value.verify ?? 'auto', roles: {
    tester: { tier: 'standard', ...value.roles?.tester, ...(overrides.testerModel === undefined ? {} : {model: overrides.testerModel}) },
    scenario: { tier: preset === 'economy' ? 'small' : 'standard', ...value.roles?.scenario, ...(overrides.scenarioModel === undefined ? {} : {model: overrides.scenarioModel}) },
    verifier: { tier: 'strong', ...value.roles?.verifier, ...(overrides.verifierModel === undefined ? {} : {model: overrides.verifierModel}) }
  }};
}
function load(project, required) {
  if (!project || !isAbsolute(project)) throw new Error('--project requires an absolute project root');
  const root = realpathSync(project);
  if (!statSync(root).isDirectory()) throw new Error('project root must be a directory');
  const folder = join(root, '.shakedown');
  const file = join(folder, 'config.json');
  try { lstatSync(folder); } catch (error) { if (error.code === 'ENOENT' && !required) return {}; throw error; }
  const realFolder = realpathSync(folder);
  const inside = path => { const rel = relative(root, path); return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel); };
  if (!inside(realFolder) || !statSync(realFolder).isDirectory()) throw new Error('configuration directory must be inside project root');
  try { lstatSync(file); } catch (error) { if (error.code === 'ENOENT' && !required) return {}; throw error; }
  const realFile = realpathSync(file);
  if (!inside(realFile) || !statSync(realFile).isFile()) throw new Error('configuration must be a regular file inside project root');
  const text = readFileSync(realFile, 'utf8');
  try { return JSON.parse(text); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const position = /\bposition (\d+)/.exec(error.message)?.[1];
    throw new Error(`config.json: invalid JSON${position === undefined ? '' : ` at position ${position}`}`);
  }
}
if (isEntrypoint(import.meta.url)) {
  try {
    const opts = {}; const args = process.argv.slice(2);
    for (let i = 0; i < args.length; i++) {
      const key = args[i];
      if (!['--project', '--tester-model', '--scenario-model', '--verifier-model', '--require-config'].includes(key) || Object.hasOwn(opts, key)) throw new Error(`unknown or duplicate option: ${key}`);
      if (key === '--require-config') opts[key] = true;
      else { const value = args[++i]; if (!value || value.startsWith('--')) throw new Error(`missing value for ${key}`); opts[key] = value; }
    }
    const config = load(opts['--project'], opts['--require-config']);
    console.log(JSON.stringify(resolveConfig(config, {testerModel: opts['--tester-model'], scenarioModel: opts['--scenario-model'], verifierModel: opts['--verifier-model']})));
  } catch (error) { console.error(`config: ${error.message}`); process.exitCode = 1; }
}
