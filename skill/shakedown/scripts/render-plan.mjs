// Renders a validated plan.json as plan.md for the user to read beside the scope proposal.
// Every value taken from the plan goes through literal(), the same escaping the report uses.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isEntrypoint } from './is-entrypoint.mjs';
import { literal } from './markdown-literal.mjs';
import { validatePlan } from './validate-plan.mjs';

const list = values => values.length ? values.map(literal).join(', ') : '—';
const flag = value => value === true ? 'yes' : value === false ? 'no' : 'unknown';
const row = cells => `| ${cells.join(' | ')} |`;
const table = (header, items, cells) => items.length
  ? [row(header), row(header.map(() => '---')), ...items.map(item => row(cells(item)))]
  : ['- None'];
const priorityOrder = { P1: 1, P2: 2, P3: 3 };

export function renderPlan(plan) {
  const { app, auth, data } = plan.readiness;
  // Main writing the plan itself is named once; a delegated worker is named with its mechanism.
  const author = plan.author.mechanism === 'main' ? 'main' : `${literal(plan.author.agent)} (${literal(plan.author.mechanism)})`;
  const checks = [...plan.proposed_checks].sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
  const lines = [
    `# Shakedown plan: ${literal(plan.operation)} ${literal(plan.target)}`, '',
    `Created: ${literal(plan.created_at)} | Author: ${author}`, '',
    'This plan is a proposal. The user accepts the scope in the scope lock; the plan is neither a lock nor product authority.', '',
    '## Requirement sources', '',
    ...table(['ID', 'Kind', 'Title', 'Citation', 'Quote'], plan.requirement_sources,
      s => [literal(s.id), literal(s.kind), literal(s.title), literal(s.citation.location), literal(s.citation.quote)]), '',
    '## Readiness', '',
    row(['Area', 'Status', 'Detail']), row(['---', '---', '---']),
    row(['App', literal(app.status), `${literal(app.url)}: ${literal(app.evidence)}`]),
    row(['Authentication', `${literal(auth.proposed_mode)} (${literal(auth.environment_class)}; in scope: ${flag(auth.auth_in_scope)})`, literal(auth.note)]),
    row(['Data and mocks', `${literal(data.status)}; simulation needed: ${flag(data.needs_simulation)}`, literal(data.note)]), '',
    '## What is missing', '',
    ...table(['ID', 'Area', 'Description', 'Blocks', 'Question'], plan.gaps,
      g => [literal(g.id), literal(g.area), literal(g.description), list(g.blocks), literal(g.question)]), '',
    '## Proposed checks', '',
    ...table(['ID', 'Priority', 'Type', 'Check', 'Expectation', 'Requirements', 'Reason'], checks,
      c => [literal(c.id), literal(c.priority), literal(c.type), literal(c.title), literal(c.expectation), list(c.requirement_ids), literal(c.reason)]), '',
    '## Deliberately left out', '',
    ...table(['Subject', 'Reason'], plan.deliberately_excluded, e => [literal(e.subject), literal(e.reason)])
  ];
  return `${lines.join('\n')}\n`;
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 4 || args[0] !== '--plan' || args[2] !== '--out' || args[1].startsWith('--') || args[3].startsWith('--')) throw new Error('expected --plan <run>/plan.json --out <run>/plan.md');
    const [file, out] = [resolve(args[1]), resolve(args[3])];
    if (file === out) throw new Error('--out must differ from --plan');
    const plan = JSON.parse(readFileSync(file, 'utf8'));
    const errors = validatePlan(plan);
    if (errors.length) { console.error(JSON.stringify(errors)); process.exitCode = 1; } else writeFileSync(out, renderPlan(plan));
  } catch (e) { console.error(JSON.stringify([{ path: '/', message: e.message }])); process.exitCode = 1; }
}
