import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntrypoint } from './is-entrypoint.mjs';
import { resolveOutPath, writeArtifact } from './artifact-out.mjs';
export { resolveOutPath } from './artifact-out.mjs';

const AB = join(dirname(fileURLToPath(import.meta.url)), 'ab');
const flags = ['--probe', '--selector', '--other-selector', '--explorers', '--check-id', '--state', '--frame-id', '--element-id', '--variant', '--mode', '--design-element', '--session', '--out'];
const USAGE = 'Usage: node measure.mjs --probe <name> --selector <css> [--other-selector <css>] [--session <name> --out <run>/<name>.json]';

const probes = ['horizontal-overflow', 'element-overlap', 'text-clipping', 'contrast', 'unlinked-hex', 'technical-error', 'number-format'];

function runProbe(options) {
  const { probe, selector, otherSelector } = options;
  const selectOne = (css, label) => {
    const matches = document.querySelectorAll(css);
    if (matches.length !== 1) throw new Error(`${label} must match exactly one element`);
    return matches[0];
  };
  const element = selectOne(selector, 'selector');
  let measurements;
  if (probe === 'element-overlap') {
    const other = selectOne(otherSelector, 'other-selector');
    const box = el => {
      const style = getComputedStyle(el);
      if (!el.getClientRects().length || style.visibility !== 'visible') return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
    };
    const a = box(element), b = box(other);
    const width = a && b ? Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) : 0;
    const height = a && b ? Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)) : 0;
    measurements = { first: a, second: b, intersection_width: width, intersection_height: height, intersection_area: width * height, units: 'css px and square css px', caveat: 'Geometric intersection does not establish visual occlusion or user harm.' };
  } else {
    measurements = (() => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const text = element instanceof HTMLElement ? element.innerText : element.textContent;
      if (options.probe === 'horizontal-overflow') {
        return { client_width: element.clientWidth, scroll_width: element.scrollWidth, overflow_px: Math.max(0, element.scrollWidth - element.clientWidth), units: 'css px', caveat: 'A scrollable region may be intentional.' };
      }
      if (options.probe === 'text-clipping') {
        return { text, client_width: element.clientWidth, scroll_width: element.scrollWidth, scroll_delta: Math.max(0, element.scrollWidth - element.clientWidth), overflow_x: style.overflowX, text_overflow: style.textOverflow, white_space: style.whiteSpace, units: 'css px', caveat: 'Geometry alone does not establish whether truncation is harmful.' };
      }
      if (options.probe === 'contrast') {
        const unsupported = reason => ({ contrast_supported: false, contrast_ratio: null, reason, text, units: 'ratio' });
        const parse = value => {
          const m = value.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])] : null;
        };
        const blend = (front, back) => {
          const a = front[3] + back[3] * (1 - front[3]);
          return a === 0 ? [0, 0, 0, 0] : [0, 1, 2].map(i => (front[i] * front[3] + back[i] * back[3] * (1 - front[3])) / a).concat(a);
        };
        let foreground = parse(style.color);
        if (!foreground) return unsupported('unsupported foreground color');
        let background = [0, 0, 0, 0];
        for (let node = element; node; node = node.parentElement) {
          const css = getComputedStyle(node);
          if (css.backgroundImage !== 'none' || css.filter !== 'none' || css.backdropFilter !== 'none' || Number(css.opacity) !== 1 || css.mixBlendMode !== 'normal') return unsupported('image, gradient, opacity, filter or blending makes effective contrast unknown');
          // An opaque background ends color accumulation, but ancestor effects
          // can still change the rendered foreground and must all be checked.
          if (background[3] < 0.99999) {
            const color = parse(css.backgroundColor);
            if (!color) return unsupported('unsupported background color');
            background = blend(background, color);
          }
        }
        background = blend(background, [255, 255, 255, 1]);
        foreground = blend(foreground, background);
        const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        if (center && center !== element && !element.contains(center) && !center.contains(element)) return unsupported('overlapping element may alter the effective background');
        const luminance = color => color.slice(0, 3).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        const a = luminance(foreground), b = luminance(background);
        return { contrast_supported: true, contrast_ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), foreground, background, text, units: 'ratio', caveat: 'Computed colors only; this is not a WCAG conformance verdict.' };
      }
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!parent || parent.closest('input,textarea,select,script,style,[hidden],[aria-hidden="true"]')) continue;
        const css = getComputedStyle(parent), r = parent.getBoundingClientRect();
        if (css.display === 'none' || css.visibility !== 'visible' || r.width === 0 || r.height === 0) continue;
        nodes.push({ text: node.nodeValue || '', href: parent.closest('a[href]')?.href ?? null });
      }
      const found = [], numericTokens = [];
      for (const item of nodes) {
        if (options.probe === 'number-format') {
          for (const match of item.text.matchAll(/(?:\b(?:NaN|Infinity|undefined)\b|[-+]?\d[\d,.]*(?:[eE][-+]?\d+)?(?:[kKmMbB])?)/g)) {
            numericTokens.push({ text: match[0], exponential: /[eE][-+]?\d+$/.test(match[0]), separators: [...match[0]].filter(c => c === ',' || c === '.') });
          }
        }
        let pattern;
        if (options.probe === 'unlinked-hex') pattern = /\b0x[0-9a-fA-F]{40,64}\b/g;
        else if (options.probe === 'technical-error') pattern = /\b(?:TypeError|ReferenceError|RangeError|SyntaxError|Uncaught)\b[^\n]*/g;
        else pattern = /\b(?:NaN|Infinity|undefined)\b|\b\d+\.\d+\.\d+\b/g;
        for (const match of item.text.matchAll(pattern)) {
          let explorer = null;
          if (item.href) { try { explorer = options.explorers.includes(new URL(item.href).origin); } catch { explorer = false; } }
          found.push({ text: match[0], href: item.href, actionable_link: item.href !== null, authorized_explorer: explorer });
        }
      }
      return { text, candidates: found, ...(options.probe === 'number-format' ? { numeric_tokens: numericTokens } : {}), pattern_count: options.probe === 'unlinked-hex' ? found.filter(x => !x.actionable_link).length : found.length, units: 'matches', caveat: options.probe === 'number-format' ? 'Number locale, token semantics, exponents and compact notation require context.' : options.probe === 'unlinked-hex' ? 'Links, copy-only controls, abbreviated text and explorer intent require context.' : 'Visible text patterns are candidates, not semantic verdicts.' };
    })();
  }
  return { probe, selector, other_selector: otherSelector ?? null, url: location.href, viewport: { width: window.innerWidth, height: window.innerHeight }, measurements };
}

async function runDesignProbe(options) {
  const { selector, checkId, state, frameId, elementId, variant, mode, designElement } = options;
  const viewport = () => ({ width: innerWidth, height: innerHeight });
  const startUrl = location.href, startViewport = viewport();
  const errors = [];
  const result = { probe:'design-properties', check_id:checkId, state, frame_id:frameId, element_id:elementId, variant:variant ?? null, mode:mode ?? null, viewport:startViewport, selector, url:startUrl, actual:{ unavailable:'not measured' }, readiness:{ fonts_loaded:false, layout_stable:false, status:'blocked', sampling_limit:3 }, context:{ dpr:devicePixelRatio, root_font_size:parseFloat(getComputedStyle(document.documentElement).fontSize), zoom:{ css:null, visual:visualViewport?.scale ?? null, browser:null, reason:'browser or OS zoom cannot be determined independently' }, scroll:{ x:scrollX, y:scrollY, containers:[] } }, errors };
  const block = (property, reason) => { errors.push({property,reason}); };
  const select = (css, label) => {
    let nodes;
    try { nodes = document.querySelectorAll(css); } catch { throw new Error(`${label}: invalid selector`); }
    if (nodes.length !== 1) throw new Error(`${label}: expected exactly one match, found ${nodes.length}`);
    const node = nodes[0], style = getComputedStyle(node), r = node.getBoundingClientRect();
    if (!node.isConnected || !node.getClientRects().length || style.visibility !== 'visible' || style.display === 'none' || r.width <= 0 || r.height <= 0) throw new Error(`${label}: not visibly rendered`);
    for (let ancestor=node; ancestor; ancestor=ancestor.parentElement) if (Number(getComputedStyle(ancestor).opacity) === 0) throw new Error(`${label}: not visibly rendered`);
    return node;
  };
  const rect = node => { const r=node.getBoundingClientRect(); return { x:r.x, y:r.y, document_x:r.x+scrollX, document_y:r.y+scrollY, width:r.width, height:r.height }; };
  const wait = promise => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('readiness timeout')), Math.max(0, deadline-performance.now())))]);
  const deadline = performance.now()+5000;
  try {
    const target=select(selector,'target');
    const peers=(designElement.gaps ?? []).map(g=>({ ...g, node:select(g.selector, `peer ${g.peer}`) }));
    await wait(document.fonts.ready);
    const style=getComputedStyle(target);
    const formControl=target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    const sensitive=target instanceof HTMLInputElement && (target.type === 'password' || (target.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/).some(token=>['current-password','new-password','one-time-code','cc-number','cc-csc'].includes(token)));
    const valueEmpty=()=>sensitive ? (target.hasAttribute('placeholder') ? target.matches(':placeholder-shown') : null) : formControl ? target.value === '' : null;
    const observedState=()=>({hover:target.matches(':hover'),focus:target.matches(':focus'),focus_visible:target.matches(':focus-visible'),disabled:target.matches(':disabled'),value_empty:valueEmpty(),invalid:target.matches(':invalid')});
    const colorValue=name=>name==='placeholder-color' ? getComputedStyle(target,'::placeholder').getPropertyValue('color') : getComputedStyle(target).getPropertyValue(name);
    if (document.fonts.status !== 'loaded' || !document.fonts.check(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`)) throw new Error('requested font unavailable');
    result.readiness.fonts_loaded=true;
    const sample=()=>JSON.stringify([rect(target),...peers.map(p=>rect(p.node)),...['paddingTop','paddingRight','paddingBottom','paddingLeft','color','backgroundColor','fontFamily','fontWeight','fontSize','lineHeight','letterSpacing','borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(p=>getComputedStyle(target)[p]),...(designElement.colors ?? []).map(c=>colorValue(typeof c==='string' ? c : c.property)),formControl ? (sensitive ? null : target.value) : target.innerText,observedState()]);
    let previous=sample(), consecutive=0;
    while (consecutive < 3) {
      await wait(new Promise(resolve=>requestAnimationFrame(resolve)));
      const next=sample(); consecutive=next===previous ? consecutive+1 : 0; previous=next;
    }
    if (select(selector,'target') !== target || peers.some(p=>select(p.selector,`peer ${p.peer}`)!==p.node) || location.href!==startUrl || JSON.stringify(viewport())!==JSON.stringify(startViewport)) throw new Error('target, route or viewport changed during readiness');
    result.readiness.layout_stable=true; result.readiness.status='ready';
    const computed=getComputedStyle(target), number=(value, property) => {
      if (!/^-?(?:\d+\.?\d*|\.\d+)px$/.test(value)) { block(property, `unresolved CSS value: ${value}`); return null; }
      return parseFloat(value);
    };
    const placeholder=formControl && valueEmpty() === true && target.hasAttribute('placeholder');
    const copy=sensitive && !placeholder ? null : formControl ? (placeholder ? target.getAttribute('placeholder') : target.value) : (target instanceof HTMLElement ? target.innerText : target.textContent);
    if (sensitive && !placeholder) block('copy','copy unavailable for sensitive control');
    const actual={ units:'css px', rect:rect(target), padding:{}, gaps:[], colors:[], typography:{}, radius:{}, copy:copy === null ? null : copy.replace(/\r\n?/g,'\n'), ...(placeholder ? {copy_source:'placeholder'} : {}) };
    result.observed_state=observedState();
    for (const side of ['top','right','bottom','left']) actual.padding[side]=number(computed.getPropertyValue(`padding-${side}`),`spacing.padding.${side}`);
    for (const peer of peers) { const r=rect(peer.node), a=actual.rect; actual.gaps.push({peer:peer.peer,axis:peer.axis,selector:peer.selector,rect:r,value:peer.axis==='x' ? r.x-a.x-a.width : r.y-a.y-a.height}); }
    for (const property of designElement.colors ?? []) {
      const name=typeof property==='string' ? property : property.property, raw=colorValue(name), match=raw.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
      const value=match ? [Number(match[1]),Number(match[2]),Number(match[3]),match[4] ? (match[4].endsWith('%') ? parseFloat(match[4])/100 : Number(match[4])) : 1] : null;
      if (!value) block(`colors.${name}${mode ? `.${mode}` : ''}`,`unsupported color: ${raw}`);
      actual.colors.push({property:name,raw,value});
    }
    actual.typography={family:computed.fontFamily,weight:Number(computed.fontWeight) || computed.fontWeight,size:number(computed.fontSize,'typography.size'),line_height:number(computed.lineHeight,'typography.line_height'),letter_spacing:computed.letterSpacing==='normal' ? 0 : number(computed.letterSpacing,'typography.letter_spacing')};
    for (const [corner,css] of Object.entries({top_left:'top-left',top_right:'top-right',bottom_right:'bottom-right',bottom_left:'bottom-left'})) {
      const values=computed.getPropertyValue(`border-${css}-radius`).split(/\s+/);
      actual.radius[corner]={x:number(values[0],`radius.${corner}.x`),y:number(values[1] ?? values[0],`radius.${corner}.y`)};
    }
    let incomparable=false;
    for (const node of [target,...peers.map(p=>p.node)]) for (let parent=node;parent;parent=parent.parentElement) {
      const s=getComputedStyle(parent), transform=s.transform, zoom=s.zoom;
      if (parent.scrollLeft || parent.scrollTop) result.context.scroll.containers.push({ selector:parent.id ? `#${parent.id}` : parent.tagName.toLowerCase(), x:parent.scrollLeft, y:parent.scrollTop });
      if (transform && transform !== 'none') { try { const matrix=new DOMMatrixReadOnly(transform); if (!matrix.is2D || matrix.a!==1 || matrix.b!==0 || matrix.c!==0 || matrix.d!==1) incomparable=true; } catch { incomparable=true; } }
      if (['scale','rotate','translate','perspective'].some(property => s[property] && s[property] !== 'none')) incomparable=true;
      if (zoom && zoom !== 'normal' && Number(zoom)!==1) incomparable=true;
    }
    result.context.zoom.css=computed.zoom;
    if (incomparable) for (const property of ['size','spacing','typography','radius']) block(property,'transform or CSS zoom makes computed and rendered units incomparable');
    result.actual=actual;
  } catch (error) {
    result.readiness.status='blocked';
    result.readiness.reason=error.message; block('*',error.message);
    result.actual={unavailable:error.message};
  }
  return result;
}

export function probeExpression({ probe, selector = 'body', otherSelector, explorers = [], checkId, state, frameId, elementId, variant = null, mode = null, designElement } = {}) {
  if (probe === 'design-properties') {
    for (const [name,value] of Object.entries({selector,checkId,state,frameId,elementId})) if (typeof value !== 'string' || !value) throw new Error(`${name} is required`);
    if (!designElement || typeof designElement !== 'object' || Array.isArray(designElement)) throw new Error('design-element is required');
    if (designElement.gaps !== undefined && (!Array.isArray(designElement.gaps) || designElement.gaps.some(g=>!g || typeof g.peer !== 'string' || !g.peer || !['x','y'].includes(g.axis) || typeof g.selector !== 'string' || !g.selector))) throw new Error('peer configuration is invalid');
    return `(${runDesignProbe.toString()})(${JSON.stringify({selector,checkId,state,frameId,elementId,variant,mode,designElement})})`;
  }
  if (!probes.includes(probe)) throw new Error('unknown probe');
  if (typeof selector !== 'string' || !selector) throw new Error('selector is required');
  if (probe === 'element-overlap' && (typeof otherSelector !== 'string' || !otherSelector)) throw new Error('other-selector is required');
  if (!Array.isArray(explorers) || !explorers.every(item => typeof item === 'string')) throw new Error('explorers must be an array of origins');
  return `(${runProbe.toString()})(${JSON.stringify({ probe, selector, otherSelector, explorers })})`;
}

export function parseArgs(argv) {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) return { help: true };
  const values = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!flags.includes(argv[i]) || argv[i + 1] === undefined) throw new Error(`invalid arguments: ${argv[i]}`);
    if (Object.hasOwn(values, argv[i])) throw new Error(`duplicate ${argv[i]}`);
    values[argv[i]] = argv[i + 1];
  }
  if ((values['--session'] === undefined) !== (values['--out'] === undefined)) throw new Error('--session and --out are required together');
  if (values['--session'] !== undefined && (!/^[\p{L}\p{N}_-]+$/u.test(values['--session']) || values['--session'].startsWith('-'))) throw new Error('--session accepts letters, numbers, hyphens and underscores only and cannot start with an option');
  return values;
}


export function evalArgs(session, expression) {
  return ['--session', session, '--json', 'eval', '-b', Buffer.from(expression, 'utf8').toString('base64')];
}

const failureMessage = error => (typeof error.stderr === 'string' && error.stderr.trim()) || error.message;

export function measurementResponse(raw) {
  let response;
  try { response = JSON.parse(raw); } catch { throw new Error('probe evaluation returned invalid JSON'); }
  if (!response || response.success !== true || !response.data || !Object.hasOwn(response.data, 'result')) {
    throw new Error(`probe evaluation failed: ${response?.error?.message ?? response?.error ?? 'invalid response envelope'}`);
  }
  return response;
}

if (isEntrypoint(import.meta.url)) {
  try {
    const values = parseArgs(process.argv.slice(2));
    if (values.help) {
      console.log(USAGE);
    } else {
      const expression = probeExpression({ probe: values['--probe'], selector: values['--selector'], otherSelector: values['--other-selector'], explorers: values['--explorers'] === undefined ? [] : JSON.parse(values['--explorers']), checkId:values['--check-id'], state:values['--state'], frameId:values['--frame-id'], elementId:values['--element-id'], variant:values['--variant'], mode:values['--mode'], designElement:values['--design-element'] === undefined ? undefined : JSON.parse(values['--design-element']) });
      if (values['--session'] === undefined) {
        console.log(expression);
      } else {
        const out = resolveOutPath(values['--out']);
        let raw = '';
        try {
          raw = execFileSync(AB, evalArgs(values['--session'], expression), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
          measurementResponse(raw);
        } catch (error) {
          if (typeof error.stdout === 'string') raw = error.stdout;
          const message = failureMessage(error);
          writeArtifact(`${out}.error.json`, `${JSON.stringify({ error: message, output: raw || null }, null, 2)}\n`);
          throw new Error(`probe evaluation failed: ${message}`);
        }
        writeArtifact(out, raw.endsWith('\n') ? raw : `${raw}\n`);
        console.log(`measure ${values['--probe']} -> ${values['--out']}`);
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
