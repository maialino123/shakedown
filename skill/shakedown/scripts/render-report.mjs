import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { validateReport } from './validate-report.mjs';

try {
  const args = Object.fromEntries(Array.from({length:(process.argv.length-2)/2},(_,i)=>[process.argv[2+i*2],process.argv[3+i*2]]));
  if (!args['--report'] || !args['--out']) throw new Error('expected --report and --out');
  const file = resolve(args['--report']), report = JSON.parse(readFileSync(file));
  const errors = validateReport(report, dirname(file));
  if (errors.length) throw new Error(JSON.stringify(errors));
  const esc = value => String(value ?? '').replaceAll('|','\\|').replaceAll('\n',' ');
  const links = paths => paths.map(p => `[${esc(p)}](${p.split('/').map(segment => encodeURIComponent(segment).replaceAll('(', '%28').replaceAll(')', '%29')).join('/')})`).join(', ') || '—';
  const literal = value => {
    const text = value == null ? '—' : typeof value === 'string' ? value : JSON.stringify(value);
    return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
      .replaceAll('|','&#124;').replaceAll('\n','<br>').replaceAll('\r','')
      .replaceAll('\\','&#92;').replaceAll('`','&#96;').replaceAll('*','&#42;')
      .replaceAll('_','&#95;').replaceAll('[','&#91;').replaceAll(']','&#93;')
      .replaceAll('!','&#33;').replaceAll('~','&#126;');
  };
  const literalLinks = paths => paths.map(p => `[${literal(p)}](${p.split('/').map(segment => encodeURIComponent(segment).replaceAll('(', '%28').replaceAll(')', '%29')).join('/')})`).join(', ') || '—';
  const executed = report.coverage.filter(p => ['passed','failed'].includes(p.status)).length;
  const lines = [`# Shakedown report: ${esc(report.run_id)}`, '', `Operation: ${esc(report.operation)} | Target: ${esc(report.target_kind)} | Revision: ${esc(report.revision ?? 'unavailable')}`, '', `Environment: ${esc(report.environment)} | Identity: ${esc(report.identity)}`, '', `Auth: ${esc(report.auth.mode)} | Environment: ${esc(report.auth.environment_class)} | In scope: ${report.auth.auth_in_scope} | Note: ${esc(report.auth.note)}`, '', `## Coverage`, '', `Status: **${report.status}**; executed ${executed} / ${report.coverage.length} pairs.`, '', '| Check | Viewport | Status | Evidence |', '| --- | --- | --- | --- |'];
  for (const p of report.coverage) lines.push(`| ${esc(p.check_id)} | ${p.viewport.width}×${p.viewport.height} | ${p.status} | ${links(p.evidence)} |`);
  for (const status of ['blocked','untested']) lines.push('', `### ${status}`, '', ...report.coverage.filter(p => p.status === status).map(p => `- ${esc(p.check_id)} ${p.viewport.width}×${p.viewport.height}`), ...(report.coverage.some(p => p.status === status) ? [] : ['- None']));
  lines.push('', '## Findings', '', '| ID | Check | Title | Certainty | Investigation class | Check status |', '| --- | --- | --- | --- | --- | --- |');
  for (const f of report.findings) lines.push(`| ${esc(f.id)} | ${esc(f.check_id)} | ${esc(f.title)} | ${f.certainty} | ${f.investigation_class} | ${f.check_status} |`);
  for (const f of report.findings) lines.push('', `### ${esc(f.id)}: ${esc(f.title)}`, '', `- Expected: ${esc(f.expected.description)}; source: ${esc(f.expected.source)}; quote: ${esc(f.expected.quote)}${f.usability_invariant ? `; usability invariant: ${esc(f.usability_invariant)}` : ''}`, `- Observed: ${esc(f.observed)}`, `- Actions: ${f.actions.map(esc).join('; ')}`, `- Revision: ${esc(f.revision ?? 'unavailable')}; URL: ${esc(f.url)}; state: ${esc(f.state)}; viewport: ${f.viewport.width}×${f.viewport.height}`, `- Evidence: ${links(f.evidence)}; measurements: ${links(f.measurements)}`, ...(f.cells ? [`- Seen at: ${f.cells.map(c => `${esc(c.check_id)} ${c.viewport.width}×${c.viewport.height} (${esc(c.state)}): ${links(c.evidence)}`).join('; ')}`] : []));
  if (report.probe_reviews) {
    lines.push('', '## Screen probe review', '', '| Probe | Category / retained items | Disposition | Target | Reason | Evidence |', '| --- | --- | --- | --- | --- | --- |');
    for (const review of report.probe_reviews) {
      const target = review.finding_id !== undefined ? literal(review.finding_id) : Number.isInteger(review.observation_index) ? `observation ${review.observation_index}` : '—';
      lines.push(`| ${literalLinks([review.probe])} | ${literal(review.category)} / ${review.items.map(i => literal(i)).join(', ')} (${review.count}) | ${literal(review.disposition)} | ${target} | ${literal(review.reason)} | ${literalLinks(review.evidence ?? [])} |`);
    }
  }
  const roleLiteral = value => {
    if (value == null) return '—';
    const text = String(value).replace(/\r\n?|\n/g, ' ').replaceAll('|', '\\|');
    const ticks = '`'.repeat(Math.max(0, ...Array.from(text.matchAll(/`+/g), match => match[0].length)) + 1);
    const pad = text.startsWith('`') || text.endsWith('`') || (text.startsWith(' ') && text.endsWith(' ') && text.trim()) ? ' ' : '';
    return `${ticks}${pad}${text}${pad}${ticks}`;
  };
  if (report.delegation) {
    lines.push('', '## Delegation', '', '| Role | Preset | Tier | Requested model | Effective model | Agent | Mechanism | Note |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const role of ['tester','scenario']) if (report.delegation[role]) {
      const row = report.delegation[role];
      lines.push(`| ${role} | ${roleLiteral(row.preset)} | ${roleLiteral(row.tier)} | ${roleLiteral(row.requested_model)} | ${roleLiteral(row.effective_model)} | ${roleLiteral(row.agent)} | ${roleLiteral(row.mechanism)} | ${roleLiteral(row.note)} |`);
    }
  }
  if (report.verification) {
    const row = report.verification.verifier;
    lines.push('', '## Verification', '', '| Preset | Tier | Requested model | Effective model | Agent | Mechanism | Note |', '| --- | --- | --- | --- | --- | --- | --- |');
    lines.push(`| ${roleLiteral(row.preset)} | ${roleLiteral(row.tier)} | ${roleLiteral(row.requested_model)} | ${roleLiteral(row.effective_model)} | ${roleLiteral(row.agent)} | ${roleLiteral(row.mechanism)} | ${roleLiteral(row.note)} |`);
    lines.push('', '| Finding | Verdict | Reason | Evidence references |', '| --- | --- | --- | --- |');
    for (const result of report.verification.results) lines.push(`| ${roleLiteral(result.finding_id)} | ${roleLiteral(result.verdict)} | ${roleLiteral(result.reason)} | ${result.evidence_refs.map(roleLiteral).join(', ') || '—'} |`);
  }
  if (report.design) {
    const reference = ref => ref ? `[${literal(ref.path)}](${ref.path.split('/').map(s => encodeURIComponent(s).replaceAll('(', '%28').replaceAll(')', '%29')).join('/')}#${encodeURIComponent(ref.pointer)})` : '—';
    lines.push('', '## Design conformance', '', '| Check | State | Viewport | Frame | Element | Variant | Mode | Property | Expected | Actual | Tolerance | Status / reason | Spec | Measurement |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    const spec = JSON.parse(readFileSync(resolve(dirname(file), report.design.spec), 'utf8'));
    if (spec.frames.some(frame => frame.source_url.startsWith('synthetic:'))) lines.splice(lines.length - 2, 0, 'Source: synthetic authored contract; not Figma MCP.', '');
    for (const row of report.design.rows) lines.push(`| ${literal(row.check_id)} | ${literal(row.state)} | ${row.viewport.width}×${row.viewport.height} | ${literal(row.frame_id)} | ${literal(row.element_id)} | ${literal(row.variant)} | ${literal(row.mode)} | ${literal(row.property)} | ${literal(row.expected)} | ${literal(row.actual)} | ${literal(row.tolerance)} | ${literal(row.status)}${row.reason ? `: ${literal(row.reason)}` : ''} | ${reference(row.spec_ref)} | ${reference(row.measurement_ref)} |`);
  }
  if (report.schema_version === 5) {
    lines.push('', '## Added exploration', '', '| Description | URL | Viewport | State | Provenance | Evidence |', '| --- | --- | --- | --- | --- | --- |');
    for (const o of report.added_exploration) lines.push(`| ${literal(o.description)} | ${literal(o.url)} | ${o.viewport.width}×${o.viewport.height} | ${literal(o.state)} | ${literal(o.provenance)} | ${literalLinks(o.evidence)} |`);
    lines.push('', `Budget: ${report.budget.budget_seconds ?? 'unlimited'} s | Elapsed: ${report.budget.elapsed_seconds} s | Stop reason: ${report.budget.stop_reason}`);
    lines.push('', '## Environment blockers', '', ...(report.blockers.length ? report.blockers.map(s => `- ${esc(s)}`) : ['- None']));
  } else {
    for (const [title, list] of [['Added exploration', report.added_exploration], ['Environment blockers', report.blockers]]) lines.push('', `## ${title}`, '', ...(list.length ? list.map(s => `- ${esc(s)}`) : ['- None']));
  }
  lines.push('', '## Cleanup', '', report.cleanup, '');
  writeFileSync(args['--out'], lines.join('\n'));
} catch (error) { console.error(error.message); process.exitCode = 1; }
