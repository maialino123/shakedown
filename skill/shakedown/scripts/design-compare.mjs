import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import { isEntrypoint } from './is-entrypoint.mjs';

const schema = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../references/design-spec.schema.json')));
const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const family = s => typeof s === 'string' ? s.split(',')[0].trim().replace(/^(['"])(.*)\1$/, '$2').toLowerCase() : s;
const cellKey = x => JSON.stringify([x.check_id, x.state, x.viewport?.width, x.viewport?.height]);
const identity = x => JSON.stringify([cellKey(x), x.frame_id, x.element_id, x.variant ?? null, x.mode ?? null]);
const finite = x => {
  if (typeof x === 'number' && !Number.isFinite(x)) throw new Error('nonfinite number');
  if (x && typeof x === 'object') Object.values(x).forEach(finite);
};

export function stateMismatchReason(state, measurement) {
  const field = {hover:'hover',focus:'focus','focus-visible':'focus_visible',disabled:'disabled',filled:'value_empty','validation-error':'invalid'}[state];
  return field && measurement.observed_state?.[field] !== (state === 'filled' ? false : true) ? `observed state does not confirm locked state: ${state}` : null;
}

export function validateDesignSpec(spec) {
  finite(spec);
  if (!validate(spec)) throw new Error(`invalid design spec: ${JSON.stringify(validate.errors)}`);
  const frames = new Set();
  for (const frame of spec.frames) {
    if (frames.has(frame.id)) throw new Error(`duplicate frame ${frame.id}`);
    frames.add(frame.id);
    if (!Number.isFinite(Date.parse(frame.captured_at))) throw new Error('invalid capture timestamp');
    const ids = new Set();
    for (const el of frame.elements) {
      if (ids.has(el.id)) throw new Error(`duplicate element ${el.id}`);
      ids.add(el.id);
      if (el.source.some(p => !frame.raw.includes(p))) throw new Error('dangling source reference');
      const seen = new Set();
      const lookup = property => property.split('.').reduce((value,key)=>value?.[key],el);
      for (const u of el.unsupported ?? []) {
        if (seen.has(u.property)) throw new Error('duplicate unsupported property');
        seen.add(u.property);
        const colorProperty = u.property.startsWith('colors.') ? u.property.slice('colors.'.length) : null;
        if (lookup(u.property) !== undefined || (colorProperty && (el.colors ?? []).some(c=>c.property===colorProperty))) throw new Error(`conflicting unsupported property ${u.property}`);
      }
      const required = ['size.width','size.height','spacing.padding.top','spacing.padding.right','spacing.padding.bottom','spacing.padding.left','spacing.gaps','colors','typography.family','typography.weight','typography.size','typography.line_height','typography.letter_spacing','copy'];
      for (const corner of ['top_left','top_right','bottom_right','bottom_left']) for (const axis of ['x','y']) required.push(`radius.${corner}.${axis}`);
      for (const property of required) {
        if (lookup(property) !== undefined) continue;
        const parts=property.split('.');
        if (!parts.some((_,i)=>seen.has(parts.slice(0,i+1).join('.')))) throw new Error(`missing property or unsupported reason: ${property}`);
      }
      const colors = new Set();
      for (const c of el.colors ?? []) {
        const key = JSON.stringify([c.property, c.mode ?? null]);
        if (colors.has(key)) throw new Error('duplicate color property and mode');
        colors.add(key);
      }
    }
    for (const el of frame.elements) {
      const gaps = new Set();
      for (const gap of el.spacing?.gaps ?? []) {
        if (!ids.has(gap.peer) || gap.peer === el.id) throw new Error('dangling gap peer');
        const key = JSON.stringify([gap.peer,gap.axis]);
        if (gaps.has(key)) throw new Error('duplicate gap');
        gaps.add(key);
      }
    }
  }
  return true;
}

// The measurements argument is an array of phase-2 records; refs address that retained array.
export function compareDesign(spec, measurements, lock, paths = {}) {
  validateDesignSpec(spec); finite(measurements); finite(lock);
  const design = lock?.design ?? lock;
  if (!design || typeof design.spec !== 'string' || !Array.isArray(design.mapping) || !design.mapping.length || !design.tolerances || typeof design.tolerances !== 'object' || Array.isArray(design.tolerances)) throw new Error('invalid accepted design lock');
  for (const [key, value] of Object.entries(design.tolerances)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`invalid tolerance ${key}`);
    if ((key === 'colors' || key.startsWith('colors.') || key === 'typography' || key.startsWith('typography.')) && value !== 0) throw new Error(`exact comparison required for ${key}`);
  }
  if (!Array.isArray(measurements)) throw new Error('measurements must be an array');
  const measureMap = new Map();
  measurements.forEach((m, i) => { const k = identity(m); if (measureMap.has(k)) throw new Error('duplicate measurement'); measureMap.set(k, { m, i }); });
  const cells = new Set(), rows = [], used = new Set();
  for (const map of design.mapping) {
    if (!map.check_id || typeof map.state !== 'string' || !map.state || !map.viewport || !Number.isFinite(map.viewport.width) || !Number.isFinite(map.viewport.height) || !map.url || !Array.isArray(map.elements) || !Object.hasOwn(map, 'frame_id')) throw new Error('invalid mapping');
    const key = cellKey(map); if (cells.has(key)) throw new Error('duplicate mapping cell'); cells.add(key);
    const base = { check_id: map.check_id, state: map.state, viewport: map.viewport, frame_id: map.frame_id };
    if (map.frame_id === null) {
      if (map.elements.length) throw new Error('unavailable frame must have no elements');
      rows.push({ kind:'unavailable', ...base, element_id:null, property:null, expected:null, actual:null, tolerance:null, status:'untested', spec_ref:null, measurement_ref:null, reason:'untested-by-design' }); continue;
    }
    const fi = spec.frames.findIndex(f => f.id === map.frame_id);
    if (fi < 0) throw new Error(`missing linked frame ${map.frame_id}`);
    const frame = spec.frames[fi];
    if (!map.elements.length) throw new Error('frame elements mismatch');
    if ((frame.viewport.width !== map.viewport.width || frame.viewport.height !== map.viewport.height) && (typeof map.size_mismatch_reason !== 'string' || !map.size_mismatch_reason.trim())) throw new Error('frame viewport mismatch requires an acceptance reason');
    const selections = new Set();
    for (const selection of [...map.elements].sort((a,b) => JSON.stringify([a.element_id,a.variant ?? null,a.mode ?? null]).localeCompare(JSON.stringify([b.element_id,b.variant ?? null,b.mode ?? null]), 'en'))) {
      const selectionKey = JSON.stringify([selection.element_id, selection.variant ?? null, selection.mode ?? null]);
      if (selections.has(selectionKey)) throw new Error('duplicate element selection');
      selections.add(selectionKey);
      const ei = frame.elements.findIndex(e => e.id === selection.element_id), el = frame.elements[ei];
      if (!el) throw new Error('missing mapped element');
      if ((el.variant ?? null) !== (selection.variant ?? null) || (el.state !== undefined && el.state !== map.state)) throw new Error('variant or state mismatch');
      const modes = new Set((el.colors ?? []).map(c => c.mode ?? null));
      if (modes.size && !modes.has(selection.mode ?? null)) throw new Error('missing or wrong color mode');
      const entry = measureMap.get(identity({ ...base, element_id:el.id, variant:selection.variant, mode:selection.mode }));
      if (!entry) throw new Error(`missing measurement for ${el.id}`);
      const {m, i: mi} = entry; used.add(mi);
      if (m.probe !== 'design-properties' || m.selector !== el.selector || m.url !== map.url || m.viewport?.width !== map.viewport.width || m.viewport?.height !== map.viewport.height) throw new Error('measurement identity mismatch');
      const specBase = `/frames/${fi}/elements/${ei}`, measBase = `/${mi}/actual`;
      const wholeReason = (m.errors ?? []).find(e => e.property === '*')?.reason || (m.readiness?.status !== 'ready' ? m.readiness?.reason || 'measurement not ready' : null) || stateMismatchReason(map.state,m);
      if (wholeReason) {
        const ref = paths.measurementRefs?.[mi];
        rows.push({kind:'comparison', ...base, element_id:el.id, variant:selection.variant ?? null, mode:selection.mode ?? null, property:'*', expected:null, actual:null, tolerance:null, status:'blocked', spec_ref:{path:paths.spec ?? design.spec,pointer:specBase}, measurement_ref:ref ? {path:ref.path,pointer:ref.pointer ?? ''} : {path:paths.measurements ?? 'measurements.json',pointer:`/${mi}`}, reason:wholeReason});
        continue;
      }
      const add = (property, expected, actual, sp, mp, category, unavailable) => {
        const tolerance = category === 'colors' || category === 'typography' ? 0 : (design.tolerances[property] ?? design.tolerances[category] ?? (category === 'size' || category === 'spacing' ? 1 : 0));
        const err = (m.errors ?? []).find(e => e.property === property || e.property === category || e.property === '*');
        const invalid = actual !== undefined && actual !== null && (Array.isArray(expected) ? !Array.isArray(actual) || actual.length !== expected.length || actual.some(x=>typeof x !== 'number' || !Number.isFinite(x)) : typeof actual !== typeof expected);
        const reason = unavailable || err?.reason || (m.readiness?.status !== 'ready' ? m.readiness?.reason || 'measurement not ready' : null) || (actual === undefined || actual === null || invalid ? 'actual value unavailable or invalid' : null);
        let status = 'blocked';
        if (!reason) {
          const left = property === 'typography.family' ? family(expected) : expected;
          const right = property === 'typography.family' ? family(actual) : actual;
          status = typeof left === 'number' && typeof right === 'number' ? (Math.abs(left-right) <= tolerance ? 'passed' : 'failed') : (equal(left,right) ? 'passed' : 'failed');
        }
        const ref = paths.measurementRefs?.[mi];
        const pointer = reason ? '' : mp.slice(`/${mi}`.length);
        rows.push({ kind:'comparison', ...base, element_id:el.id, variant:selection.variant ?? null, mode:selection.mode ?? null, property, expected:expected ?? null, actual:actual ?? null, tolerance, status, spec_ref:{path:paths.spec ?? design.spec,pointer:sp}, measurement_ref:ref ? {path:ref.path,pointer:`${ref.pointer ?? ''}${pointer}`} : {path:paths.measurements ?? 'measurements.json',pointer:reason ? `/${mi}` : mp}, ...(reason ? {reason} : {}) });
      };
      for (const side of ['width','height']) if (el.size?.[side] !== undefined) add(`size.${side}`,el.size[side],m.actual?.rect?.[side],`${specBase}/size/${side}`,`${measBase}/rect/${side}`,'size');
      for (const side of ['top','right','bottom','left']) if (el.spacing?.padding?.[side] !== undefined) add(`spacing.padding.${side}`,el.spacing.padding[side],m.actual?.padding?.[side],`${specBase}/spacing/padding/${side}`,`${measBase}/padding/${side}`,'spacing');
      (el.spacing?.gaps ?? []).forEach((g, gi) => {
        const matches=(m.actual?.gaps ?? []).map((value,index)=>({value,index})).filter(x=>x.value.peer===g.peer && x.value.axis===g.axis);
        if (matches.length>1) throw new Error('duplicate peer measurement');
        const ai=matches[0]?.index ?? -1, gap=matches[0]?.value, peer=frame.elements.find(e=>e.id===g.peer);
        if (gap && gap.selector!==peer.selector) throw new Error('peer selector mismatch');
        if (gap && (!gap.rect || !m.actual.rect || !Number.isFinite(gap.rect.x) || !Number.isFinite(gap.rect.y) || !Number.isFinite(m.actual.rect.x) || !Number.isFinite(m.actual.rect.y) || !Number.isFinite(m.actual.rect.width) || !Number.isFinite(m.actual.rect.height))) throw new Error('peer rectangle required');
        if (gap) { const expectedGap=g.axis==='x' ? gap.rect.x-m.actual.rect.x-m.actual.rect.width : gap.rect.y-m.actual.rect.y-m.actual.rect.height; if (Math.abs(expectedGap-gap.value)>1e-9) throw new Error('peer gap inconsistent with rectangles'); }
        add(`spacing.gaps.${g.peer}.${g.axis}`,g.value,gap?.value,`${specBase}/spacing/gaps/${gi}/value`,`${measBase}/gaps/${ai}/value`,'spacing');
      });
      (el.colors ?? []).forEach((c, ci) => { if ((c.mode ?? null) !== (selection.mode ?? null)) return; const ai = (m.actual?.colors ?? []).findIndex(x => x.property === c.property); add(`colors.${c.property}${c.mode ? `.${c.mode}` : ''}`,c.value,m.actual?.colors?.[ai]?.value,`${specBase}/colors/${ci}/value`,`${measBase}/colors/${ai}/value`,'colors'); });
      for (const field of ['family','weight','size','line_height','letter_spacing']) if (el.typography?.[field] !== undefined) add(`typography.${field}`,el.typography[field],m.actual?.typography?.[field],`${specBase}/typography/${field}`,`${measBase}/typography/${field}`,'typography');
      for (const corner of ['top_left','top_right','bottom_right','bottom_left']) for (const axis of ['x','y']) if (el.radius?.[corner]?.[axis] !== undefined) add(`radius.${corner}.${axis}`,el.radius[corner][axis],m.actual?.radius?.[corner]?.[axis],`${specBase}/radius/${corner}/${axis}`,`${measBase}/radius/${corner}/${axis}`,'radius');
      if (Object.hasOwn(el,'copy')) add('copy',el.copy,m.actual?.copy,`${specBase}/copy`,`${measBase}/copy`,'copy');
      (el.unsupported ?? []).forEach((u, ui) => add(u.property,null,null,`${specBase}/unsupported/${ui}`,`${measBase}`,u.property,u.reason));
    }
  }
  if (used.size !== measurements.length) throw new Error('unmapped measurement');
  rows.sort((a,b) => JSON.stringify([a.check_id,a.state,a.viewport.width,a.viewport.height,a.frame_id,a.element_id,a.variant ?? null,a.mode ?? null,a.property]).localeCompare(JSON.stringify([b.check_id,b.state,b.viewport.width,b.viewport.height,b.frame_id,b.element_id,b.variant ?? null,b.mode ?? null,b.property]), 'en'));
  return rows;
}

if (isEntrypoint(import.meta.url)) {
  try {
    const args = process.argv.slice(2); if (args.length !== 8) throw new Error('expected --spec --measurements --lock --out');
    const opts = Object.fromEntries(Array.from({length:4}, (_,i) => [args[i*2],args[i*2+1]]));
    for (const flag of ['--spec','--measurements','--lock','--out']) if (!opts[flag]) throw new Error(`missing ${flag}`);
    const load = p => JSON.parse(readFileSync(p,'utf8'));
    const rows = compareDesign(load(opts['--spec']),load(opts['--measurements']),load(opts['--lock']),{spec:opts['--spec'],measurements:opts['--measurements']});
    writeFileSync(opts['--out'], `${JSON.stringify(rows,null,2)}\n`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
