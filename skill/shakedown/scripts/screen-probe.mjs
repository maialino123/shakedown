// Deterministic screen probe: reports DOM facts for the current page of an existing
// agent-browser session so a tester can confirm visible defects. The probe source is a
// single execFile argument, so no JavaScript ever passes through a shell.
//
// Manual check against the rendered fixture:
//   node fixture/server.mjs --port 4321 &
//   skill/shakedown/scripts/ab --session probe open http://127.0.0.1:4321/
//   node skill/shakedown/scripts/screen-probe.mjs --session probe --out run/evidence/probe-home-1280.json
//   skill/shakedown/scripts/ab --session probe close
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntrypoint } from './is-entrypoint.mjs';
import { resolveOutPath, writeArtifact } from './artifact-out.mjs';
export { resolveOutPath } from './artifact-out.mjs';

const AB = join(dirname(fileURLToPath(import.meta.url)), 'ab');
export const MAX_ITEMS = 50;
const USAGE = 'Usage: node screen-probe.mjs --session <name> --out <run>/evidence/probe-<screen>-<viewport>.json';
export const SUSPECT_TEXT_PATTERN = /\b(undefined|NaN|null)\b|\[object Object\]|\{\{|Error \d{3}|not found|Exception|TypeError/;

// Runs in the page. It returns a JSON string because agent-browser prints a string
// result as JSON text, which summarize parses defensively.
function screenProbe() {
  const MAX = 50;
  const style = el => getComputedStyle(el);
  const visible = el => {
    if (!el || el.nodeType !== 1) return false;
    const rect = el.getBoundingClientRect(), s = style(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && s.visibility !== 'collapse' && Number(s.opacity) > 0 && rect.width > 0 && rect.height > 0;
  };
  const hint = el => {
    if (!el || el.nodeType !== 1) return String(el);
    if (el.id) return '#' + CSS.escape(el.id);
    const classes = Array.from(el.classList).slice(0, 2).map(name => '.' + CSS.escape(name)).join('');
    return el.tagName.toLowerCase() + classes;
  };
  const box = rect => ({ x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) });
  const collector = () => {
    const items = [];
    let count = 0;
    return { add(item) {
      count += 1;
      if (items.length >= MAX) return;
      for (const [key, value] of Object.entries(item)) {
        if (typeof value === 'string' && value.length > 300) {
          item[key] = value.slice(0, 300);
          item.truncated = true;
        }
      }
      items.push(item);
    }, result: () => ({ count, items }) };
  };
  const brokenImages = collector(), overflow = collector(), overlaps = collector(), suspectText = collector();
  const elements = Array.from(document.querySelectorAll('*'));

  for (const el of elements) {
    if (el.tagName === 'IMG' && visible(el) && el.complete && el.naturalWidth === 0) brokenImages.add({ src: el.currentSrc || el.src, rect: box(el.getBoundingClientRect()) });
  }

  for (const el of elements) {
    if (!visible(el) || el === document.documentElement || el === document.body) continue;
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) overflow.add({ selector: hint(el), kind: 'scroll', scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    const parent = el.parentElement;
    const text = Array.from(el.childNodes).some(node => node.nodeType === 3 && node.nodeValue.trim());
    if (!parent || !text) continue;
    const rect = el.getBoundingClientRect(), outer = parent.getBoundingClientRect();
    if (rect.left < outer.left - 1 || rect.right > outer.right + 1 || rect.top < outer.top - 1 || rect.bottom > outer.bottom + 1) {
      overflow.add({ selector: hint(el), kind: 'outside-parent', parent: hint(parent), rect: box(rect), parentRect: box(outer) });
    }
  }

  const interactive = 'a[href],button,input,select,textarea,summary,[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="tab"],[role="menuitem"],[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
  for (const el of document.querySelectorAll(interactive)) {
    if (!visible(el)) continue;
    const rect = el.getBoundingClientRect(), x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === el || el.contains(hit)) continue;
    overlaps.add({ selector: hint(el), hit: hint(hit), point: { x: Math.round(x), y: Math.round(y) } });
  }

  const pattern = /SUSPECT_TEXT_PATTERN_PLACEHOLDER/;
  const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
  if (document.body) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue.replace(/\s+/g, ' ').trim();
      if (!text || !pattern.test(text)) continue;
      const el = node.parentElement;
      if (!el || skip.has(el.tagName) || !visible(el)) continue;
      suspectText.add({ text, selector: hint(el) });
    }
  }

  return JSON.stringify({
    url: location.href,
    viewport: { width: innerWidth, height: innerHeight },
    capturedAt: new Date().toISOString(),
    brokenImages: brokenImages.result(),
    overflow: overflow.result(),
    overlaps: overlaps.result(),
    suspectText: suspectText.result(),
  });
}

export const PROBE_SOURCE = `(${screenProbe.toString().replace('/SUSPECT_TEXT_PATTERN_PLACEHOLDER/', SUSPECT_TEXT_PATTERN.toString())})()`;

const isItem = item => Boolean(item) && typeof item === 'object' && !Array.isArray(item);

function parseJson(raw, label) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') throw new Error(`${label} returned no output`);
  const text = raw.trim();
  if (!text) throw new Error(`${label} returned no output`);
  try { return JSON.parse(text); } catch { throw new Error(`${label} output is not JSON`); }
}

function parseProbe(raw) {
  let value = parseJson(raw, 'probe');
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof value === 'string') { value = parseJson(value, 'probe'); continue; }
    if (isItem(value) && isItem(value.data) && 'result' in value.data) { value = value.data.result; continue; }
    break;
  }
  if (!isItem(value)) throw new Error('probe output is not an object');
  if (typeof value.url !== 'string' || !value.url) throw new Error('probe output is missing url');
  if (!isItem(value.viewport) || !Number.isFinite(value.viewport.width) || !Number.isFinite(value.viewport.height)) throw new Error('probe output is missing viewport');
  if (typeof value.capturedAt !== 'string' || !Number.isFinite(Date.parse(value.capturedAt))) throw new Error('probe output is missing capturedAt');
  return value;
}

function normalizeClass(raw) {
  if (Array.isArray(raw)) return { count: raw.length, items: raw.filter(isItem).slice(0, MAX_ITEMS) };
  if (!isItem(raw)) return { count: 0, items: [] };
  const valid = Array.isArray(raw.items) ? raw.items.filter(isItem) : [];
  const items = valid.slice(0, MAX_ITEMS);
  const count = Number.isInteger(raw.count) && raw.count >= items.length ? raw.count : valid.length;
  return { count, items };
}

function targets(nodes) {
  let truncated = false;
  if (!Array.isArray(nodes)) return { nodes: [], truncated };
  const result = nodes.slice(0, MAX_ITEMS).map(node => {
    const target = node?.target;
    const value = typeof target === 'string' ? target : Array.isArray(target)
      ? target.map(part => Array.isArray(part) ? part.join(' >>> ') : String(part)).join(' ')
      : typeof node?.html === 'string' ? node.html : null;
    if (value && value.length > 300) { truncated = true; return value.slice(0, 300); }
    return value;
  }).filter(Boolean);
  return { nodes: result, truncated };
}

const errorText = value => typeof value === 'string' ? value : String(value?.message ?? 'a11y command failed');

export function normalizeA11y(raw) {
  try {
    let value = parseJson(raw, 'a11y');
    if (isItem(value) && value.success === false) throw new Error(errorText(value.error));
    if (isItem(value) && isItem(value.data)) value = value.data;
    if (isItem(value) && value.error) throw new Error(errorText(value.error));
    const list = Array.isArray(value) ? value : value?.violations;
    if (!Array.isArray(list)) throw new Error('invalid a11y JSON');
    return {
      violations: list.filter(isItem).slice(0, MAX_ITEMS).map(violation => {
        const { nodes, truncated } = targets(violation.nodes);
        return {
          id: String(violation.id ?? 'unknown'),
          impact: typeof violation.impact === 'string' ? violation.impact : null,
          nodes,
          ...(truncated ? { truncated: true } : {}),
        };
      }),
    };
  } catch (error) {
    return { violations: null, error: error.message };
  }
}

function errorList(value) {
  if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map(item => (typeof item === 'string' ? item : String(item?.text ?? JSON.stringify(item))).slice(0, 4000));
  const list = isItem(value) ? value.data?.errors ?? value.errors : undefined;
  return Array.isArray(list) ? errorList(list) : [];
}

export function normalizeErrors(raw) {
  if (raw === null) return null;
  if (isItem(raw) && raw.success === false) return null;
  if (raw && typeof raw === 'object') return errorList(raw);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const text = raw.trim();
  if (/^[[{]/.test(text)) {
    try { return normalizeErrors(JSON.parse(text)); } catch { /* fall through to the plain-text form */ }
  }
  const blocks = text.split(/^(?=✗\s)/m).map(block => block.trim()).filter(Boolean);
  return (blocks.length ? blocks : [text]).slice(0, MAX_ITEMS).map(block => block.replace(/^✗\s*/, '').slice(0, 4000));
}

export function summarize(rawEval, rawA11y, rawErrors) {
  const probe = parseProbe(rawEval);
  return {
    schema: 1,
    url: probe.url,
    viewport: { width: probe.viewport.width, height: probe.viewport.height },
    capturedAt: probe.capturedAt,
    brokenImages: normalizeClass(probe.brokenImages),
    overflow: normalizeClass(probe.overflow),
    overlaps: normalizeClass(probe.overlaps),
    suspectText: normalizeClass(probe.suspectText),
    a11y: normalizeA11y(rawA11y),
    pageErrors: normalizeErrors(rawErrors),
  };
}

export function assertSamePage(probe, rawContext) {
  let context = parseJson(rawContext, 'page context');
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof context === 'string') { context = parseJson(context, 'page context'); continue; }
    if (isItem(context) && isItem(context.data) && 'result' in context.data) { context = context.data.result; continue; }
    break;
  }
  if (!isItem(context) || context.url !== probe.url || context.viewport?.width !== probe.viewport.width || context.viewport?.height !== probe.viewport.height) {
    throw new Error('page URL or viewport changed between probe calls; refusing to save');
  }
}

const CONTEXT_SOURCE = 'JSON.stringify({url: location.href, viewport: {width: innerWidth, height: innerHeight}})';


export function parseArgs(argv) {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) return { help: true };
  const values = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i], value = argv[i + 1];
    if (flag !== '--session' && flag !== '--out') throw new Error(`unknown argument ${flag}`);
    if (value === undefined || value === '' || value.startsWith('--')) throw new Error(`missing value for ${flag}`);
    if (Object.hasOwn(values, flag)) throw new Error(`duplicate ${flag}`);
    values[flag] = value;
  }
  if (!values['--session']) throw new Error('missing --session');
  if (!values['--out']) throw new Error('missing --out');
  if (!/^[\p{L}\p{N}_-]+$/u.test(values['--session'])) throw new Error('--session accepts letters, numbers, hyphens and underscores only');
  return values;
}

function runAb(args) {
  return execFileSync(AB, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 120_000 });
}

const failureMessage = error => (typeof error.stderr === 'string' && error.stderr.trim()) || error.message;

if (isEntrypoint(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      console.log(USAGE);
    } else {
      const out = resolveOutPath(args['--out']);
      let probeRaw;
      try { probeRaw = runAb(['--session', args['--session'], 'eval', PROBE_SOURCE]); }
      catch (error) { throw new Error(`probe evaluation failed: ${failureMessage(error)}`); }
      let a11yRaw = '';
      try { a11yRaw = runAb(['--session', args['--session'], 'a11y', '--json']); }
      catch (error) { a11yRaw = JSON.stringify({ error: failureMessage(error) }); }
      // `errors` is the tab's buffered errors, not necessarily errors from this capture.
      let errorsRaw = null;
      try { errorsRaw = runAb(['--session', args['--session'], 'errors']); }
      catch (error) { console.error(`screen-probe: page errors unavailable: ${failureMessage(error)}`); }
      const result = summarize(probeRaw, a11yRaw, errorsRaw);
      let contextRaw;
      try { contextRaw = runAb(['--session', args['--session'], 'eval', CONTEXT_SOURCE]); }
      catch (error) { throw new Error(`page context check failed: ${failureMessage(error)}`); }
      assertSamePage(result, contextRaw);
      writeArtifact(out, `${JSON.stringify(result, null, 2)}\n`);
      console.log(`screen-probe ${result.url} ${JSON.stringify({
        brokenImages: result.brokenImages.count,
        overflow: result.overflow.count,
        overlaps: result.overlaps.count,
        suspectText: result.suspectText.count,
        a11y: result.a11y.violations?.length ?? 'unavailable',
        pageErrors: result.pageErrors?.length ?? 'unavailable',
      })}`);
    }
  } catch (error) {
    console.error(`screen-probe: ${error.message}`);
    console.error(USAGE);
    process.exitCode = 1;
  }
}
