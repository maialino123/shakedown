import Ajv from 'ajv';
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntrypoint } from './is-entrypoint.mjs';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { compareDesign, stateMismatchReason, validateDesignSpec } from './design-compare.mjs';
import { PNG } from 'pngjs';

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(resolve(here, '../references/report.schema.json')));
const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(schema);
const validateScenarioSchema = ajv.compile(JSON.parse(readFileSync(resolve(here, '../references/scenarios.schema.json'))));
function contained(realRoot, path, pointer, error) {
  if (isAbsolute(path) || path.split(/[\\/]/).some(p => p === '..') || /(^|[\\/])(?:auth|session|storage-state|cookies?)(?:[.\\/]|$)/i.test(path)) { error(pointer, 'unsafe evidence path'); return null; }
  try {
    const real = realpathSync(resolve(realRoot, path)); const rel = relative(realRoot, real);
    if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !statSync(real).isFile() || /(^|[\\/])(?:auth|session|storage-state|cookies?)(?:[.\\/]|$)/i.test(rel)) throw new Error('path escapes run, is secret state, or is not a file');
    return real;
  } catch (e) { error(pointer, `unavailable or unsafe file: ${e.message}`); return null; }
}
function readJson(realRoot, path, pointer, error) {
  const file = contained(realRoot, path, pointer, error); if (!file) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { error(pointer, `invalid JSON: ${e.message}`); return null; }
}
export function validateScenarios(root) {
  const errors = [];
  const error = (path, message) => errors.push({ path, message });
  let realRoot;
  try { realRoot = realpathSync(root); } catch (e) { error('/scenarios', e.message); return errors; }
  try { lstatSync(resolve(realRoot, 'scenarios.json')); }
  catch (e) { if (e.code !== 'ENOENT') error('/scenarios', `unavailable file: ${e.message}`); return errors; }
  const artifact = readJson(realRoot, 'scenarios.json', '/scenarios', error);
  if (errors.length) return errors;
  if (!validateScenarioSchema(artifact)) return validateScenarioSchema.errors.map(e => ({ path: `/scenarios${e.instancePath}`, message: e.message }));
  const totals = new Map();
  for (const candidate of artifact.candidates) {
    if (!totals.has(candidate.dimension)) totals.set(candidate.dimension, { Critical: 0, High: 0, Medium: 0, Low: 0 });
    totals.get(candidate.dimension)[candidate.severity]++;
  }
  const covered = new Set();
  artifact.coverage.forEach((row, i) => {
    if (covered.has(row.dimension)) error(`/scenarios/coverage/${i}/dimension`, 'duplicate dimension');
    covered.add(row.dimension);
    const expected = totals.get(row.dimension) || { Critical: 0, High: 0, Medium: 0, Low: 0 };
    for (const severity of ['Critical', 'High', 'Medium', 'Low']) {
      if (row[severity] !== expected[severity]) error(`/scenarios/coverage/${i}/${severity}`, 'must equal retained candidate count');
    }
  });
  for (const dimension of totals.keys()) {
    if (!covered.has(dimension)) error('/scenarios/coverage', `missing dimension ${dimension}`);
  }
  const ids = new Set();
  artifact.candidates.forEach((candidate, i) => {
    if (ids.has(candidate.id)) error(`/scenarios/candidates/${i}/id`, 'duplicate candidate id');
    ids.add(candidate.id);
  });
  const { iterations, consecutive_zero_new, kept_count, bound } = artifact.budget;
  if (kept_count !== artifact.candidates.length) error('/scenarios/budget/kept_count', 'must equal candidate count');
  if (iterations !== artifact.iterations.length) error('/scenarios/budget/iterations', 'must equal iteration log length');
  if (artifact.mode === 'iterations') {
    if (artifact.requested_iterations !== iterations) error('/scenarios/requested_iterations', 'must equal completed iterations');
  } else if ('requested_iterations' in artifact) error('/scenarios/requested_iterations', 'only permitted in iterations mode');
  if (artifact.mode === 'one-shot' && iterations !== 0) error('/scenarios/iterations', 'one-shot has no iteration log');
  let zeroNew = 0, run = 0, previous;
  const matched = new Set(), candidates = new Map(artifact.candidates.map(c => [c.id, c]));
  artifact.iterations.forEach((entry, i) => {
    const path = `/scenarios/iterations/${i}`;
    if (entry.n !== i + 1) error(`${path}/n`, 'must be sequential');
    if (artifact.mode === 'saturation' && zeroNew >= 2) error(path, 'continued after saturation');
    zeroNew = entry.classification === 'new' ? 0 : zeroNew + 1;
    run = entry.dimension === previous ? run + 1 : 1;
    previous = entry.dimension;
    if (run > 3) error(`${path}/dimension`, 'must rotate after three consecutive iterations');
    const kept = entry.classification === 'new' || entry.classification === 'variant';
    if (kept) {
      const candidate = candidates.get(entry.candidate_id);
      if (!candidate || matched.has(entry.candidate_id) || candidate.dimension !== entry.dimension || candidate.classification !== entry.classification) error(`${path}/candidate_id`, 'must uniquely match a kept candidate with the same dimension and classification');
      matched.add(entry.candidate_id);
    } else if (entry.candidate_id !== null) error(`${path}/candidate_id`, 'discarded iterations must have null candidate_id');
  });
  if (consecutive_zero_new !== zeroNew) error('/scenarios/budget/consecutive_zero_new', 'must equal trailing non-New iterations');
  if (artifact.mode !== 'one-shot' && matched.size !== artifact.candidates.length) error('/scenarios/candidates', 'each kept candidate must correspond to one iteration');
  if (artifact.mode === 'saturation' && zeroNew < 2 && iterations !== bound) error('/scenarios/iterations', 'saturation must stop at two consecutive non-New iterations or the bound');
  return errors;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pairKey = (id, v) => JSON.stringify([id, v.width, v.height]);
const text = value => typeof value === 'string' && /\S/.test(value);
const probeCategories = ['brokenImages', 'overflow', 'overlaps', 'suspectText', 'a11y', 'pageErrors'];
// The acceptance record: who accepted the scope and how, so a reader can trace the lock to a person.
function validateAcceptance(lock, error) {
  if (!text(lock.accepted_by)) error('/scope-lock/accepted_by', 'record who accepted the scope and how: form, chat or delivery brief');
}

// Lock-only trace rules, shared by report validation and the pre-acceptance draft check.
function validateTraceLock(lock, root, error) {
  let scenarios;
  try { lstatSync(resolve(root, 'scenarios.json')); scenarios = readJson(root, 'scenarios.json', '/scenarios', error); }
  catch (e) { if (e.code !== 'ENOENT') error('/scenarios', e.message); }
  const accepted = new Set((Array.isArray(scenarios?.candidates) ? scenarios.candidates : []).filter(c => c.main_verdict === 'accepted').map(c => c.id));
  const mapped = new Set(), excluded = new Set();
  for (const [i, check] of lock.checklist.entries()) {
    if (!check || check.scenario_ids === undefined) continue;
    if (!Array.isArray(check.scenario_ids) || !check.scenario_ids.length || check.scenario_ids.some(id => !text(id)) || new Set(check.scenario_ids).size !== check.scenario_ids.length) {
      error(`/scope-lock/checklist/${i}/scenario_ids`, 'must be a nonempty array of unique scenario IDs'); continue;
    }
    for (const id of check.scenario_ids) {
      if (!accepted.has(id)) error(`/scope-lock/checklist/${i}/scenario_ids`, `unknown or unaccepted scenario ${id}`);
      mapped.add(id);
    }
  }
  if (lock.scenario_exclusions !== undefined && !Array.isArray(lock.scenario_exclusions)) error('/scope-lock/scenario_exclusions', 'must be an array');
  for (const [i, item] of (Array.isArray(lock.scenario_exclusions) ? lock.scenario_exclusions : []).entries()) {
    if (!item || !accepted.has(item.scenario_id) || !text(item.reason) || excluded.has(item.scenario_id)) error(`/scope-lock/scenario_exclusions/${i}`, 'requires a unique accepted scenario and a pre-lock reason');
    else excluded.add(item.scenario_id);
  }
  for (const id of accepted) if (!mapped.has(id)) error('/scope-lock/checklist', `accepted scenario ${id} has no mapped check; record a wholly excluded candidate as not accepted`);
}
// Draft lock check before acceptance: the structure report validation will later require.
export function validateLock(lock, root) {
  const errors = [];
  const error = (path, message) => errors.push({ path: path || '/', message });
  let realRoot;
  try { realRoot = realpathSync(root); } catch (e) { error('/artifacts', e.message); return errors; }
  errors.push(...validateScenarios(realRoot));
  if (!lock || typeof lock !== 'object' || Array.isArray(lock)) { error('/scope-lock', 'must be an object'); return errors; }
  if (lock.trace_version !== 1) error('/scope-lock/trace_version', 'trace_version 1 required');
  if (!Array.isArray(lock.checklist) || !lock.checklist.length || !Array.isArray(lock.viewports) || !lock.viewports.length) { error('/scope-lock', 'checklist and viewports required'); return errors; }
  const ids = new Set(), sizes = new Set();
  for (const [i, check] of lock.checklist.entries()) {
    if (!text(check?.id) || ids.has(check.id)) error(`/scope-lock/checklist/${i}/id`, 'must be a unique nonblank check ID'); else ids.add(check.id);
  }
  for (const [i, v] of lock.viewports.entries()) {
    const key = `${v?.width}x${v?.height}`;
    if (!Number.isInteger(v?.width) || !Number.isInteger(v?.height) || v.width <= 0 || v.height <= 0 || sizes.has(key)) error(`/scope-lock/viewports/${i}`, 'must be a unique positive integer width and height'); else sizes.add(key);
  }
  if (!Object.hasOwn(lock, 'budget_seconds') || (lock.budget_seconds !== null && (typeof lock.budget_seconds !== 'number' || !Number.isFinite(lock.budget_seconds) || lock.budget_seconds < 0))) error('/scope-lock/budget_seconds', 'must be a non-negative number or null');
  validateTraceLock(lock, realRoot, error);
  // A draft awaiting acceptance carries neither field; once acceptance is written it must be complete.
  if (Object.hasOwn(lock, 'accepted_at') || Object.hasOwn(lock, 'accepted_by')) validateAcceptance(lock, error);
  return errors;
}
function validateTrace(report, lock, root, error) {
  validateTraceLock(lock, root, error);

  // Discover retained artifacts independently of report citations. Never follow directory symlinks.
  const probes = new Map();
  function walk(dir, prefix = '') {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch (e) { error('/artifacts', `cannot inspect retained artifacts: ${e.message}`); return; }
    for (const entry of entries) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (/(^|[\\/])(?:auth|session|storage-state|cookies?)(?:[.\\/]|$)/i.test(path)) continue;
      if (entry.isDirectory()) { walk(resolve(dir, entry.name), path); continue; }
      if (!entry.name.endsWith('.json')) continue;
      // Filename convention applies only to screen-probe.mjs output; elsewhere (measurement envelopes, design probes) detect by format.
      const named = /^evidence\/probe-[^/]*\.json$/i.test(path);
      let file, artifact;
      try {
        file = realpathSync(resolve(root, path));
        const rel = relative(root, file);
        if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || /(^|[\\/])(?:auth|session|storage-state|cookies?)(?:[.\\/]|$)/i.test(rel) || !statSync(file).isFile()) throw new Error('unsafe artifact');
        artifact = JSON.parse(readFileSync(file, 'utf8'));
      } catch (e) { if (named) error('/probe_reviews', `invalid or unsafe probe ${path}`); continue; }
      const looksLikeProbe = artifact?.schema === 1 && probeCategories.slice(0, 4).some(key => Object.hasOwn(artifact, key));
      if (!named && !looksLikeProbe) continue;
      if (!artifact || artifact.schema !== 1 || !text(artifact.url) || !artifact.viewport || !probeCategories.slice(0, 4).every(key => Number.isInteger(artifact[key]?.count) && Array.isArray(artifact[key]?.items) && artifact[key].count >= artifact[key].items.length) || !artifact.a11y || !(artifact.a11y.violations === null || Array.isArray(artifact.a11y.violations)) || !(artifact.pageErrors === null || Array.isArray(artifact.pageErrors))) {
        error('/probe_reviews', `invalid probe ${path}`); continue;
      }
      probes.set(path, artifact);
    }
  }
  walk(root);
  const isProbe = path => probes.has(path) || [...probes.keys()].some(p => {
    try { return realpathSync(resolve(root, p)) === realpathSync(resolve(root, path)); } catch { return false; }
  });
  const nonProbeEvidence = path => {
    const file = contained(root, path, '/artifacts', error);
    return !!file && !isProbe(path) && statSync(file).size > 0;
  };
  for (const [i, pair] of report.coverage.entries()) if (['passed', 'failed'].includes(pair.status) && !pair.evidence.some(nonProbeEvidence)) error(`/coverage/${i}/evidence`, 'executed pair requires nonempty non-probe evidence');
  const reviewed = new Set();
  if (!Array.isArray(report.probe_reviews)) error('/probe_reviews', 'trace mode requires probe_reviews ([] when no retained hits)');
  for (const [i, review] of (report.probe_reviews ?? []).entries()) {
    const pointer = `/probe_reviews/${i}`, probe = probes.get(review.probe);
    if (!probe) { error(`${pointer}/probe`, 'must identify a retained probe'); continue; }
    const items = review.category === 'a11y' ? probe.a11y.violations : review.category === 'pageErrors' ? probe.pageErrors : probe[review.category]?.items;
    if (!Array.isArray(items)) { error(`${pointer}/category`, 'must identify a retained hit category'); continue; }
    for (const index of review.items) {
      const key = JSON.stringify([review.probe, review.category, index]);
      if (index >= items.length || reviewed.has(key)) error(`${pointer}/items`, 'index is out of range or reviewed more than once');
      reviewed.add(key);
    }
    if (review.count !== review.items.length) error(`${pointer}/count`, 'must equal the number of reviewed items');
    (review.evidence ?? []).forEach((path, j) => contained(root, path, `${pointer}/evidence/${j}`, error));
    const targets = (review.finding_id !== undefined) + (review.observation_index !== undefined);
    if (review.disposition === 'confirmed') {
      const finding = report.findings.find(f => f.id === review.finding_id && f.certainty === 'Confirmed');
      const observation = report.schema_version === 5 && Number.isInteger(review.observation_index) ? report.added_exploration[review.observation_index] : null;
      const target = targets === 1 ? finding ?? observation : null;
      if (!target || target.url !== probe.url || target.viewport.width !== probe.viewport.width || target.viewport.height !== probe.viewport.height || !target.evidence.includes(review.probe) || !(review.evidence ?? []).some(path => target.evidence.includes(path) && nonProbeEvidence(path))) error(pointer, 'confirmation requires exactly one matching Confirmed finding or observation citing the probe and shared nonempty non-probe evidence');
    } else {
      if (!text(review.reason)) error(`${pointer}/reason`, 'dismissed or unverified hits require a reason');
      if (targets) error(pointer, 'only a confirmed review links a finding or observation');
    }
  }
  for (const [path, probe] of probes) for (const category of probeCategories) {
    const items = category === 'a11y' ? probe.a11y.violations : category === 'pageErrors' ? probe.pageErrors : probe[category].items;
    for (let i = 0; i < (items?.length ?? 0); i++) if (!reviewed.has(JSON.stringify([path, category, i]))) error('/probe_reviews', `unreviewed retained hit ${path} ${category}/${i}`);
  }
}
export function validateReport(report, root) {
  const errors = [];
  const error = (path, message) => errors.push({ path: path || '/', message });
  if (!validateSchema(report)) return validateSchema.errors.map(e => ({ path: e.instancePath || '/', message: e.keyword === 'pattern' && ['/budget/lock_at', '/budget/stop_at'].includes(e.instancePath) ? 'must use UTC YYYY-MM-DDTHH:MM:SSZ with optional 1–3 fractional digits' : e.message }));
  if (report.auth.mode === 'existing-bypass' && report.auth.auth_in_scope) error('/auth/mode', 'existing bypass cannot test authentication');
  if (report.auth.mode === 'none' && report.auth.auth_in_scope) error('/auth/mode', 'unauthenticated scope cannot test authentication');
  if (report.auth.environment_class !== 'local' && ['existing-bypass', 'mail-catcher'].includes(report.auth.mode)) error('/auth/mode', 'bypass and mail catcher are local only');
  let realRoot;
  try { realRoot = realpathSync(root); } catch (e) { error('/artifacts', e.message); return errors; }
  const containedPath = (path, pointer) => contained(realRoot, path, pointer, error);
  const json = (path, pointer) => readJson(realRoot, path, pointer, error);
  errors.push(...validateScenarios(realRoot));
  const context = json(report.context, '/context'), lock = json('scope-lock.json', '/scope-lock');
  if (lock && Object.hasOwn(lock, 'trace_version') && lock.trace_version !== 1) error('/scope-lock/trace_version', 'unsupported trace version');
  if (lock?.trace_version === 1 && Array.isArray(lock.checklist)) validateTrace(report, lock, realRoot, error);
  else if (report.probe_reviews !== undefined) error('/probe_reviews', 'requires a trace_version 1 scope lock');
  if (!context || typeof context !== 'object' || Array.isArray(context) || context.schema_version !== 4 || context.head !== report.revision) error('/revision', 'must match v4 context head');
  if (!lock || !Array.isArray(lock.checklist) || !lock.checklist.length || !Array.isArray(lock.viewports) || !lock.viewports.length) error('/scope-lock', 'accepted checklist and viewports required');
  else {
    if (!same(lock.checklist, report.checklist)) error('/checklist', 'must match scope lock');
    if (!same(lock.viewports, report.viewports)) error('/viewports', 'must match scope lock');
    const expected = new Set();
    for (const check of lock.checklist) for (const viewport of lock.viewports) {
      if (!check?.id || !viewport?.width || !viewport?.height) { error('/scope-lock', 'invalid check or viewport'); continue; }
      const key = pairKey(check.id, viewport); if (expected.has(key)) error('/scope-lock', 'duplicate check/viewport pair'); expected.add(key);
    }
    const seen = new Set();
    report.coverage.forEach((pair, i) => {
      const key = pairKey(pair.check_id, pair.viewport);
      if (!expected.has(key)) error(`/coverage/${i}`, 'pair not in scope lock');
      if (seen.has(key)) error(`/coverage/${i}`, 'duplicate pair'); seen.add(key);
      if (['passed','failed'].includes(pair.status) && !pair.evidence.length) error(`/coverage/${i}/evidence`, 'executed pair requires evidence');
      pair.evidence.forEach((p,j) => containedPath(p, `/coverage/${i}/evidence/${j}`));
    });
    for (const key of expected) if (!seen.has(key)) error('/coverage', `missing pair ${key}`);
  }
  if (report.schema_version === 5) {
    report.added_exploration.forEach((observation, i) => {
      const path = `/added_exploration/${i}`;
      if (Array.isArray(lock?.viewports) && lock.viewports.every(v => v && typeof v === 'object') && !lock.viewports.some(v => v.width === observation.viewport.width && v.height === observation.viewport.height)) error(`${path}/viewport`, 'must match a locked viewport');
      observation.evidence.forEach((p, j) => containedPath(p, `${path}/evidence/${j}`));
    });
    if (report.codify_plan !== undefined) containedPath(report.codify_plan, '/codify_plan');
    const budget = report.budget;
    if (typeof lock?.accepted_at !== 'string' || !lock.accepted_at) error('/budget/lock_at', 'scope-lock accepted_at required');
    else if (budget.lock_at !== lock.accepted_at) error('/budget/lock_at', 'must match scope-lock accepted_at');
    if (!Object.hasOwn(lock ?? {}, 'budget_seconds') || (lock.budget_seconds !== null && (typeof lock.budget_seconds !== 'number' || !Number.isFinite(lock.budget_seconds) || lock.budget_seconds < 0))) error('/budget/budget_seconds', 'scope-lock budget_seconds must be a non-negative number or null');
    else if (budget.budget_seconds !== lock.budget_seconds) error('/budget/budget_seconds', 'must match scope-lock budget_seconds');
    const timestamp = value => {
      const time = Date.parse(value);
      return Number.isFinite(time) && new Date(time).toISOString().slice(0, 19) === value.slice(0, 19) ? time : NaN;
    };
    const start = timestamp(budget.lock_at), end = timestamp(budget.stop_at);
    if (!Number.isFinite(start)) error('/budget/lock_at', 'must be a valid UTC timestamp');
    if (!Number.isFinite(end)) error('/budget/stop_at', 'must be a valid UTC timestamp');
    if (Number.isFinite(start) && Number.isFinite(end) && (end < start || Math.abs(budget.elapsed_seconds - (end - start) / 1000) > 2)) error('/budget/elapsed_seconds', 'must equal stop_at minus lock_at within 2 seconds');
    if (budget.stop_reason === 'budget' && (budget.budget_seconds === null || !Number.isFinite(start) || !Number.isFinite(end) || (end - start) / 1000 < 0.9 * budget.budget_seconds)) error('/budget', 'budget stop requires actual time of at least 90% of budget_seconds');
    if (budget.stop_reason === 'complete' && report.coverage.some(p => p.status === 'untested')) error('/budget/stop_reason', 'complete requires no untested coverage');
  }
  const priority = ['failed','blocked','untested','passed'];
  const aggregate = priority.find(s => report.coverage.some(p => p.status === s));
  if (aggregate !== report.status) error('/status', 'must match pair rollup');
  const designChecks = (Array.isArray(lock?.checklist) ? lock.checklist : []).filter(c => c?.kind === 'design');
  if (!lock?.design) {
    if (report.design) error('/design', 'design report requires accepted design lock');
    for (const check of designChecks) for (const pair of report.coverage.filter(p => p.check_id === check.id)) {
      if (typeof check.state !== 'string' || !check.state || pair.status !== 'blocked' || !pair.evidence.length) error('/coverage', 'design acquisition failure must remain blocked with an evidence artifact');
      else if (!pair.evidence.filter(path=>path.endsWith('.json')).some(path => { const artifact=json(path,'/coverage'); return artifact && typeof artifact.reason === 'string' && artifact.reason.length>0; })) error('/coverage', 'design acquisition blocker must have a reason');
    }
  } else if (!report.design) {
    error('/design', 'accepted design lock requires design report');
  } else {
    try {
      if (report.design.spec !== lock.design.spec) throw new Error('report spec must match accepted lock');
      const spec = json(report.design.spec, '/design/spec');
      if (!spec) throw new Error('accepted design spec unavailable');
      validateDesignSpec(spec);
      const manifest = json('design/raw/manifest.json','/design/raw/manifest');
      if (!manifest || !Array.isArray(manifest.entries)) throw new Error('raw manifest entries required');
      const manifestPaths = new Set();
      for (const entry of manifest.entries) {
        if (!entry || typeof entry.path !== 'string' || !['get_metadata','get_design_context','get_variable_defs','get_screenshot','synthetic_authority'].includes(entry.tool) || !Number.isFinite(Date.parse(entry.captured_at)) || !/^[a-f0-9]{64}$/.test(entry.sha256) || manifestPaths.has(entry.path)) throw new Error('invalid raw manifest entry');
        manifestPaths.add(entry.path);
        const file = containedPath(entry.path,'/design/raw/manifest');
        if (!file || createHash('sha256').update(readFileSync(file)).digest('hex') !== entry.sha256) throw new Error('raw manifest hash mismatch');
      }
      for (const frame of spec.frames) {
        const image=containedPath(frame.png,'/design/spec');
        if (!image) throw new Error('frame PNG unavailable');
        try { PNG.sync.read(readFileSync(image)); } catch { throw new Error('frame PNG invalid'); }
        for (const raw of frame.raw) if (!manifestPaths.has(raw)) throw new Error('raw response missing from manifest');
        for (const raw of frame.raw) {
          const entry = manifest.entries.find(item => item.path === raw);
          if ((entry.tool === 'synthetic_authority') !== frame.source_url.startsWith('synthetic:')) throw new Error('synthetic provenance must match frame source');
        }
      }
      const expectedCells = new Set();
      for (const check of designChecks) {
        if (typeof check.state !== 'string' || !check.state) throw new Error('design checklist state required');
        for (const vp of lock.viewports) expectedCells.add(pairKey(check.id,vp));
      }
      const mappedCells = new Set();
      for (const mapping of lock.design.mapping ?? []) {
        const check = designChecks.find(c=>c.id===mapping.check_id);
        const key = pairKey(mapping.check_id,mapping.viewport ?? {});
        if (!check || check.state !== mapping.state || !expectedCells.has(key) || mappedCells.has(key)) throw new Error('mapping does not match design checklist');
        mappedCells.add(key);
      }
      if (expectedCells.size !== mappedCells.size) throw new Error('incomplete design mapping');
      const records=[], refs=[], seen=new Set(), documents=new Map();
      for (const row of report.design.rows) {
        if (row.kind !== 'comparison') continue;
        const ref=row.measurement_ref;
        if (!ref || typeof ref.path !== 'string' || typeof ref.pointer !== 'string') throw new Error('measurement reference required');
        if (!documents.has(ref.path)) documents.set(ref.path,json(ref.path,'/design/rows'));
        const document=documents.get(ref.path); if (!document) throw new Error('measurement unavailable');
        const match = Array.isArray(document) ? ref.pointer.match(/^\/(0|[1-9]\d*)(?:\/|$)/) : null;
        const base=match ? `/${match[1]}` : '';
        const record=match ? document[Number(match[1])] : document;
        const key=JSON.stringify([ref.path,base]);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!record || record.probe !== 'design-properties' || !record.actual || typeof record.actual !== 'object' || !Object.keys(record.actual).length || !record.readiness || !record.context || !Array.isArray(record.errors) || record.errors.some(e=>!e || typeof e.property !== 'string' || typeof e.reason !== 'string' || !e.reason) || !Number.isFinite(record.context.dpr) || record.context.dpr <= 0 || !Number.isFinite(record.context.root_font_size) || record.context.root_font_size <= 0 || !record.context.zoom || !record.context.scroll || !Number.isFinite(record.context.scroll.x) || !Number.isFinite(record.context.scroll.y) || !Array.isArray(record.context.scroll.containers)) throw new Error('substantive measurement and context required');
        if (!['ready','blocked'].includes(record.readiness.status)) throw new Error('invalid readiness status');
        if (record.readiness.status === 'ready' && record.actual.units !== 'css px') throw new Error('ready measurement requires CSS px units');
        if (record.readiness.status === 'ready' && (!record.readiness.fonts_loaded || !record.readiness.layout_stable)) throw new Error('ready measurement lacks readiness evidence');
        if (record.readiness.status === 'blocked' && (!record.readiness.reason || !record.errors.some(e=>e.reason))) throw new Error('blocked measurement requires reason');
        records.push(record); refs.push({path:ref.path,pointer:base});
      }
      const computed=compareDesign(spec,records,lock,{spec:report.design.spec,measurementRefs:refs});
      for (const row of computed.filter(r=>r.status==='blocked' && !r.spec_ref.pointer.includes('/unsupported/'))) {
        const index=refs.findIndex(ref=>ref.path===row.measurement_ref.path && (row.measurement_ref.pointer===ref.pointer || row.measurement_ref.pointer.startsWith(`${ref.pointer}/`)));
        if (index<0 || (!records[index].errors.some(e=>e.reason===row.reason) && !(row.property==='*' && stateMismatchReason(row.state,records[index])===row.reason))) throw new Error('blocked property requires explicit measurement error');
      }
      if (!isDeepStrictEqual(computed,report.design.rows)) throw new Error('design rows differ from deterministic comparison');
      for (const pair of report.coverage.filter(p=>designChecks.some(c=>c.id===p.check_id))) {
        const statuses=report.design.rows.filter(r=>pairKey(r.check_id,r.viewport)===pairKey(pair.check_id,pair.viewport)).map(r=>r.status);
        const rollup=['failed','blocked','untested','passed'].find(s=>statuses.includes(s));
        if (!rollup || pair.status!==rollup) throw new Error('design coverage status does not match rows');
      }
      for (const [i,f] of report.findings.entries()) if (designChecks.some(c=>c.id===f.check_id)) {
        if (!f.design_rows?.length) throw new Error(`design finding ${i} requires row citations`);
        const rows=f.design_rows.map(p=>report.design.rows[Number(p.split('/').at(-1))]);
        if (rows.some(r=>!r || r.kind!=='comparison' || r.status!=='failed' || r.check_id!==f.check_id || r.state!==f.state || pairKey(r.check_id,r.viewport)!==pairKey(f.check_id,f.viewport) || !f.measurements.includes(r.measurement_ref.path))) throw new Error('design finding row citation does not match failed measured cell');
        if (f.certainty==='Suspected' && f.investigation_class==='semantic hypothesis' && !f.designer_question) throw new Error('suspected stale design requires designer question');
      }
    } catch (e) { error('/design',e.message); }
  }
  const ids = new Set();
  report.findings.forEach((f, i) => {
    const path = `/findings/${i}`;
    if (ids.has(f.id)) error(`${path}/id`, 'duplicate finding ID'); ids.add(f.id);
    const pair = report.coverage.find(p => pairKey(p.check_id,p.viewport) === pairKey(f.check_id,f.viewport));
    if (!pair || pair.status !== f.check_status) error(`${path}/check_status`, 'must match covered pair');
    const quantitativeLayout = /\b\d+(?:\.\d+)?\s*(?:px|pixels?|rem|em|%|ms|seconds?)\b/i.test(`${f.title} ${f.observed} ${f.expected.description}`);
    if ((f.quantitative || quantitativeLayout) && !f.measurements.length) error(`${path}/measurements`, 'quantitative claim requires measurement');
    if (f.revision !== report.revision) error(`${path}/revision`, 'must match context revision');
    if (f.certainty === 'Confirmed' && f.investigation_class === 'confirmed defect' && !(f.expected.source && f.expected.quote) && !f.usability_invariant) error(`${path}/expected`, 'confirmed defect requires independent authority or reproduced usability invariant');
    if (f.certainty === 'Confirmed' && f.investigation_class === 'semantic hypothesis') error(`${path}/investigation_class`, 'semantic hypotheses are suspected');
    if (f.investigation_class === 'confirmed defect' && f.certainty !== 'Confirmed') error(`${path}/certainty`, 'confirmed defect requires Confirmed certainty');
    if (['passed','failed'].includes(f.check_status) && !f.evidence.length) error(`${path}/evidence`, 'executed finding requires evidence');
    f.evidence.forEach((p,j) => containedPath(p, `${path}/evidence/${j}`));
    f.measurements.forEach((p,j) => containedPath(p, `${path}/measurements/${j}`));
    if (f.cells) {
      const first = pairKey(f.check_id, f.viewport), keys = new Set();
      f.cells.forEach((cell, j) => {
        const pointer = `${path}/cells/${j}`, key = pairKey(cell.check_id, cell.viewport);
        if (keys.has(key)) error(pointer, 'duplicate cell'); keys.add(key);
        const pair = report.coverage.find(p => pairKey(p.check_id, p.viewport) === key);
        if (!pair || pair.status !== f.check_status) error(pointer, 'cell must be a covered pair whose status equals the finding check_status');
        if (!cell.evidence.length) error(`${pointer}/evidence`, 'each cell requires its own evidence');
        cell.evidence.forEach((p, k) => containedPath(p, `${pointer}/evidence/${k}`));
      });
      if (!f.cells.some(cell => pairKey(cell.check_id, cell.viewport) === first && cell.state === f.state)) error(`${path}/cells`, 'must include the finding check_id, state and viewport');
    }
  });
  const verified = new Set();
  const nonImage = p => { const file = contained(realRoot, p, '/verification', () => {}); return file && /\.(?:json|txt|md|log|html|csv)$/i.test(file); };
  if (report.verification && !report.verification.results.length) error('/verification/results', 'must contain at least one result');
  report.verification?.results.forEach((result, i) => {
    const path = `/verification/results/${i}`;
    const finding = report.findings.find(f => f.id === result.finding_id);
    if (!finding) { error(`${path}/finding_id`, 'must reference an existing finding'); return; }
    if (verified.has(result.finding_id)) error(`${path}/finding_id`, 'duplicate verification result');
    verified.add(result.finding_id);
    if (result.verdict === 'upheld' && finding.certainty !== 'Confirmed') error(`${path}/verdict`, 'upheld finding must remain Confirmed');
    if (result.verdict !== 'upheld' && finding.certainty === 'Confirmed') error(`${path}/verdict`, 'downgraded or rejected finding must not remain Confirmed');
    if (result.verdict === 'upheld' && ![...finding.evidence, ...finding.measurements].some(nonImage)) error(`${path}/verdict`, 'upheld finding requires non-image evidence');
    if (result.verdict === 'upheld' && !result.evidence_refs.some(nonImage)) error(`${path}/evidence_refs`, 'upheld verdict requires non-image evidence');
    result.evidence_refs.forEach((p, j) => containedPath(p, `${path}/evidence_refs/${j}`));
  });
  if (report.verification) for (const finding of report.findings) {
    if (finding.certainty === 'Confirmed' && !verified.has(finding.id)) error('/verification/results', `missing verdict for Confirmed finding ${finding.id}`);
  }
  return errors;
}
// New-run validation: the report rules plus a trace lock, schema version 5 and the acceptance record.
// Archived reports keep validating with validateReport alone.
export function validateNewRun(report, root) {
  const errors = validateReport(report, root);
  const error = (path, message) => errors.push({ path, message });
  let realRoot;
  try { realRoot = realpathSync(root); } catch { return errors; }
  const lock = readJson(realRoot, 'scope-lock.json', '/scope-lock', error);
  if (lock?.trace_version !== 1) error('/scope-lock/trace_version', 'trace_version 1 required');
  else validateAcceptance(lock, error);
  if (report?.schema_version !== 5) error('/schema_version', 'new runs require schema_version 5');
  return errors;
}
if (isEntrypoint(import.meta.url)) {
  try {
    const args = {};
    for (let i = 2; i < process.argv.length; i++) {
      const arg = process.argv[i];
      if (arg === '--require-trace') { args[arg] = true; continue; }
      if (!['--report', '--artifacts', '--lock'].includes(arg) || !process.argv[i + 1] || process.argv[i + 1].startsWith('--')) throw new Error('expected --report <file> --artifacts <dir> [--require-trace], or --lock <file> --artifacts <dir>');
      args[arg] = process.argv[++i];
    }
    const finish = (errors, ok) => { if (errors.length) { console.error(JSON.stringify(errors)); process.exitCode = 1; } else console.log(ok); };
    if (args['--lock']) {
      if (args['--report'] || args['--require-trace'] || !args['--artifacts']) throw new Error('expected --lock <file> --artifacts <dir>');
      const root = realpathSync(args['--artifacts']), file = realpathSync(args['--lock']), rel = relative(root, file);
      if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('lock must be inside the run');
      finish(validateLock(JSON.parse(readFileSync(file, 'utf8')), root), 'lock valid');
    } else {
      if (!args['--report'] || !args['--artifacts']) throw new Error('expected --report and --artifacts');
      const root = realpathSync(args['--artifacts']), file = realpathSync(args['--report']);
      if (dirname(file) !== root || basename(file) !== 'report.json') throw new Error('report.json must be in the run root');
      const report = JSON.parse(readFileSync(file));
      const errors = args['--require-trace'] ? validateNewRun(report, root) : validateReport(report, root);
      finish(errors, 'report valid');
    }
  } catch (e) { console.error(JSON.stringify([{path:'/',message:e.message}])); process.exitCode = 1; }
}
