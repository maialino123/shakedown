import { readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { isEntrypoint } from './is-entrypoint.mjs';
import { validateReport } from './validate-report.mjs';

const text = value => typeof value === 'string' && value.trim().length > 0;
export function eligibility(finding, report) {
  if (finding.certainty !== 'Confirmed' || finding.investigation_class !== 'confirmed defect') return 'not a confirmed product defect';
  if (finding.check_status !== 'failed') return 'finding is not a failed check';
  if (!finding.expected || !text(finding.expected.description) || !text(finding.expected.source) || !text(finding.expected.quote)) return 'independent expected source and quote required';
  if (!Array.isArray(finding.actions) || !finding.actions.some(text) || !Array.isArray(finding.evidence) || !finding.evidence.some(text) || !text(finding.url) || !text(finding.state)) return 'usable reproduction and evidence required';
  if (finding.revision !== report.revision || !report.coverage.some(p => p.check_id === finding.check_id && p.status === finding.check_status && p.viewport.width === finding.viewport?.width && p.viewport.height === finding.viewport?.height)) return 'finding conflicts with assessed context';
  return null;
}
export function prepareCodify(report, root) {
  const errors = validateReport(report, root);
  if (errors.length) throw new Error(`invalid report: ${JSON.stringify(errors)}`);
  const eligible = [], excluded = [];
  for (const finding of report.findings) {
    const reason = eligibility(finding, report);
    if (reason) excluded.push({ id: finding.id, reason });
    else eligible.push({ id: finding.id, check_id: finding.check_id, title: finding.title, expected: finding.expected, observed: finding.observed, actions: finding.actions, revision: finding.revision, url: finding.url, state: finding.state, viewport: finding.viewport, evidence: finding.evidence });
  }
  return { schema_version: 4, run_id: report.run_id, context: report.context, revision: report.revision, eligible, excluded };
}
if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 6 || new Set(args.filter((_, i) => i % 2 === 0)).size !== 3) throw new Error('expected --report <run>/report.json --artifacts <run> --out <run>/codify-plan.json');
    const options = Object.fromEntries(Array.from({length: 3}, (_, i) => [args[i * 2], args[i * 2 + 1]]));
    if (!options['--report'] || !options['--artifacts'] || !options['--out']) throw new Error('expected --report, --artifacts and --out');
    const root = realpathSync(options['--artifacts']), reportFile = realpathSync(options['--report']), out = resolve(options['--out']);
    if (dirname(reportFile) !== root || basename(reportFile) !== 'report.json' || realpathSync(dirname(out)) !== root || basename(out) !== 'codify-plan.json') throw new Error('report.json and codify-plan.json must be in the run root');
    const report = JSON.parse(readFileSync(reportFile, 'utf8'));
    writeFileSync(out, JSON.stringify(prepareCodify(report, root), null, 2) + '\n');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
