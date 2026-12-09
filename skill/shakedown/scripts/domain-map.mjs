import Ajv from 'ajv';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(resolve(here, '../references/domain-map.schema.json'), 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: false });
const validateMap = ajv.compile(schema);
const validateEnvironment = ajv.compile({ ...schema.definitions.environment, definitions: schema.definitions });
const load = file => JSON.parse(readFileSync(file, 'utf8'));
const git = (repo, ...args) => {
  const r = spawnSync('git', ['-C', repo, ...args], { maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(r.stderr.toString().trim() || 'git failed');
  return r.stdout.toString();
};
function containedFile(repo, name) {
  const path = realpathSync(resolve(repo, name));
  const rel = relative(repo, path);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !statSync(path).isFile()) throw new Error(`not a contained file: ${name}`);
  return path;
}
function check(repo, map, context, environment) {
  const reasons = [];
  if (!context || context.schema_version !== 4 || typeof context.repo !== 'string' || typeof context.source_map_reuse !== 'boolean' || !(context.head === null || typeof context.head === 'string')) throw new Error('invalid context');
  if (!validateEnvironment(environment)) throw new Error(`invalid environment: ${ajv.errorsText(validateEnvironment.errors)}`);
  if (!context.source_map_reuse || !context.head || !map.head) return { reusable: false, reasons: ['source reuse unavailable'], reuse_kind: 'none' };
  const root = realpathSync(repo);
  if (realpathSync(context.repo) !== root || realpathSync(git(root, 'rev-parse', '--show-toplevel').trim()) !== root) throw new Error('context and repository root must match');
  const head = git(root, 'rev-parse', '--verify', 'HEAD^{commit}').trim();
  const artifacts = typeof context.artifacts === 'string' && isAbsolute(context.artifacts) ? relative(root, context.artifacts).split(sep).join('/') : '';
  const artifactPrefix = artifacts && artifacts !== '..' && !artifacts.startsWith('../') && !isAbsolute(artifacts) ? artifacts : null;
  if (head !== context.head || head !== map.head) reasons.push('HEAD changed');
  for (const [name, expected] of Object.entries(map.relevant_files)) {
    try {
      const actual = createHash('sha256').update(readFileSync(containedFile(root, name))).digest('hex');
      if (actual !== expected) reasons.push(`relevant file changed: ${name}`);
    } catch (error) {
      if (error.code !== 'ENOENT' && !error.message.startsWith('not a contained file:')) throw error;
      reasons.push(`relevant file unavailable: ${name}`);
    }
  }
  for (const { directory, files } of map.discovery) {
    try {
      const path = realpathSync(resolve(root, directory));
      const rel = relative(root, path);
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !statSync(path).isDirectory()) {
        reasons.push(`discovery directory unavailable: ${directory}`);
        continue;
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
      reasons.push(`discovery directory unavailable: ${directory}`);
      continue;
    }
    const own = name => (artifactPrefix && (name === artifactPrefix || name.startsWith(`${artifactPrefix}/`))) || /^(artifacts\/shakedown|\.agents\/skills\/shakedown|\.claude\/skills\/shakedown|\.omp\/(agent\/)?skills\/shakedown)(\/|$)/.test(name);
    const names = git(root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', `:(literal)${directory}`).split('\0').filter(name => name && !own(name));
    const present = [...new Set(names)].filter(name => {
      try { containedFile(root, name); return true; } catch (error) { if (error.code === 'ENOENT' || error.message.startsWith('not a contained file:')) return false; throw error; }
    }).sort();
    if (JSON.stringify(present) !== JSON.stringify([...files].filter(name => !own(name)).sort())) reasons.push(`discovery membership changed: ${directory}`);
  }
  let unknown = false;
  for (const key of ['deployment', 'backend', 'flags', 'data', 'role', 'tenant']) {
    const old = map.environment[key], current = environment[key];
    if (old == null || current == null) { unknown = true; reasons.push(`environment unknown: ${key}`); }
    else if (old !== current) reasons.push(`environment changed: ${key}`);
  }
  const stale = reasons.some(reason => !reason.startsWith('environment unknown:'));
  return { reusable: !stale, reasons, reuse_kind: stale ? 'none' : unknown ? 'inferred-source-only' : 'full' };
}
try {
  const [command, ...argv] = process.argv.slice(2);
  if (!['validate', 'check'].includes(command) || argv.length % 2 !== 0) throw new Error('expected validate or check and paired options');
  const args = {};
  for (let i = 0; i < argv.length; i += 2) { if (!argv[i].startsWith('--') || !argv[i + 1] || args[argv[i]]) throw new Error('invalid options'); args[argv[i]] = argv[i + 1]; }
  const required = command === 'validate' ? ['--map'] : ['--repo', '--map', '--context', '--environment'];
  if (Object.keys(args).length !== required.length || required.some(key => !args[key])) throw new Error(`expected ${required.join(' ')}`);
  const map = load(args['--map']);
  if (!validateMap(map)) throw new Error(`invalid map schema: ${ajv.errorsText(validateMap.errors)}`);
  const result = command === 'validate' ? { valid: true } : check(args['--repo'], map, load(args['--context']), load(args['--environment']));
  console.log(JSON.stringify(result));
} catch (error) { console.error(error.message); process.exitCode = 1; }
