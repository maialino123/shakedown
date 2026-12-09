// Checks that a plan.json has the expected shape and that its parts refer to each other
// consistently. It does not open the cited sources: confirming that each quote really appears
// there, and supports the expectation, stays with main.
import Ajv from 'ajv';
import { readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntrypoint } from './is-entrypoint.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(resolve(here, '../references/plan.schema.json')));
const validateSchema = new Ajv({ allErrors: true, strict: false }).compile(schema);

export function validatePlan(plan) {
  if (!validateSchema(plan)) return validateSchema.errors.map(e => ({ path: e.instancePath || '/', message: e.message }));
  const errors = [];
  const error = (path, message) => errors.push({ path, message });
  for (const list of ['requirement_sources', 'gaps', 'proposed_checks']) {
    const seen = new Set();
    plan[list].forEach((item, i) => {
      if (seen.has(item.id)) error(`/${list}/${i}/id`, 'duplicate id');
      seen.add(item.id);
    });
  }
  const sources = new Set(plan.requirement_sources.map(s => s.id));
  const checks = new Set(plan.proposed_checks.map(c => c.id));
  plan.proposed_checks.forEach((check, i) => {
    const path = `/proposed_checks/${i}/requirement_ids`;
    if (check.type === 'requirement' && check.requirement_ids.length === 0) error(path, 'requirement check needs at least one requirement id');
    if (check.type === 'observation' && check.requirement_ids.length > 0) error(path, 'observation check must not cite requirement ids');
    check.requirement_ids.forEach((id, j) => { if (!sources.has(id)) error(`${path}/${j}`, `unknown requirement id ${id}`); });
  });
  plan.gaps.forEach((gap, i) => {
    gap.blocks.forEach((id, j) => { if (!checks.has(id)) error(`/gaps/${i}/blocks/${j}`, `unknown proposed check id ${id}`); });
  });
  // Absolute, home-relative and file: paths would put machine details into a shared artifact.
  const machinePath = value => /^(\/|~|[A-Za-z]:[\\/]|file:)/i.test(value);
  plan.requirement_sources.forEach((source, i) => {
    if (machinePath(source.citation.location)) error(`/requirement_sources/${i}/citation/location`, 'citation location must be relative or a URL');
  });
  if (machinePath(plan.readiness.app.evidence)) error('/readiness/app/evidence', 'evidence must be relative to the run directory');
  // The schema checks the shape of the timestamp; a date such as month 13 or 30 February only
  // fails when it is read back.
  const created = Date.parse(plan.created_at);
  if (Number.isNaN(created) || new Date(created).toISOString().slice(0, 19) !== plan.created_at.slice(0, 19)) error('/created_at', 'created_at must be a valid UTC date and time');
  if ((plan.author.agent === null) !== (plan.author.mechanism === 'main')) error('/author/agent', 'author.agent must be null exactly when author.mechanism is main');
  return errors;
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2 || args[0] !== '--plan' || args[1].startsWith('--')) throw new Error('expected --plan <run>/plan.json');
    const file = realpathSync(args[1]);
    if (basename(file) !== 'plan.json') throw new Error('the plan file must be named plan.json');
    const errors = validatePlan(JSON.parse(readFileSync(file, 'utf8')));
    if (errors.length) { console.error(JSON.stringify(errors)); process.exitCode = 1; } else console.log('plan valid');
  } catch (e) { console.error(JSON.stringify([{ path: '/', message: e.message }])); process.exitCode = 1; }
}
