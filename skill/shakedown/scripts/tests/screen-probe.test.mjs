// Unit tests for the deterministic screen probe. The same flow was checked by hand
// against the rendered fixture:
//   node fixture/server.mjs --port 4321 &
//   skill/shakedown/scripts/ab --session probe open http://127.0.0.1:4321/
//   node skill/shakedown/scripts/screen-probe.mjs --session probe --out run/evidence/probe-home-1280.json
//   skill/shakedown/scripts/ab --session probe close
// Set SHAKEDOWN_BROWSER=1 to run that flow as an integration test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { assertSamePage, PROBE_SOURCE, SUSPECT_TEXT_PATTERN, summarize } from '../screen-probe.mjs';

const script = resolve(import.meta.dirname, '../screen-probe.mjs');
const ab = resolve(import.meta.dirname, '../ab');

function payload() {
  return {
    url: 'http://127.0.0.1:4321/',
    viewport: { width: 1280, height: 800 },
    capturedAt: '2026-11-30T00:00:00.000Z',
    brokenImages: { count: 1, items: [{ src: 'http://127.0.0.1:4321/missing.png', rect: { x: 10, y: 20, width: 30, height: 40 } }] },
    overflow: { count: 1, items: [{ selector: '#invoice-ref-1043', kind: 'outside-parent', parent: '.invoice' }] },
    overlaps: { count: 0, items: [] },
    suspectText: { count: 1, items: [{ text: '$2,310.75.00', selector: '#invoice-amount-1042' }] },
  };
}

const quoted = value => JSON.stringify(JSON.stringify(value));
const a11yEnvelope = violations => JSON.stringify({ success: true, data: { violations } });

test('summarize normalizes every probe class from agent-browser output', () => {
  const result = summarize(quoted(payload()), a11yEnvelope([{ id: 'image-alt', impact: 'critical', nodes: [{ target: ['#hero-ring'] }, { target: [['#shadow-host', '#inner']] }] }]), '');
  assert.equal(result.schema, 1);
  assert.equal(result.url, 'http://127.0.0.1:4321/');
  assert.deepEqual(result.viewport, { width: 1280, height: 800 });
  assert.equal(result.capturedAt, '2026-11-30T00:00:00.000Z');
  assert.deepEqual(result.brokenImages.items[0], { src: 'http://127.0.0.1:4321/missing.png', rect: { x: 10, y: 20, width: 30, height: 40 } });
  assert.deepEqual(result.overflow.items[0], { selector: '#invoice-ref-1043', kind: 'outside-parent', parent: '.invoice' });
  assert.deepEqual(result.overlaps, { count: 0, items: [] });
  assert.equal(result.suspectText.items[0].text, '$2,310.75.00');
  assert.deepEqual(result.a11y.violations, [{ id: 'image-alt', impact: 'critical', nodes: ['#hero-ring', '#shadow-host >>> #inner'] }]);
  assert.deepEqual(result.pageErrors, []);
});

test('summarize accepts raw JSON, the --json envelope and parsed objects', () => {
  const expected = summarize(quoted(payload()), '', '');
  assert.deepEqual(summarize(JSON.stringify(payload()), '', ''), expected);
  assert.deepEqual(summarize(JSON.stringify({ success: true, data: { result: JSON.stringify(payload()) } }), '', ''), expected);
  assert.deepEqual(summarize(payload(), '', ''), expected);
  assert.throws(() => summarize('', '', ''), /probe returned no output/);
  assert.throws(() => summarize('not json', '', ''), /probe output is not JSON/);
  assert.throws(() => summarize(JSON.stringify({ ...payload(), url: undefined }), '', ''), /missing url/);
});

test('caps every class at fifty items and keeps the reported total', () => {
  const items = Array.from({ length: 60 }, (_, i) => ({ selector: `#item-${i}` }));
  const probe = payload();
  for (const name of ['brokenImages', 'overflow', 'overlaps', 'suspectText']) probe[name] = { count: 60, items };
  const result = summarize(JSON.stringify(probe), a11yEnvelope([{ id: 'list', impact: 'moderate', nodes: items.map(item => ({ target: [item.selector] })) }]), '');
  for (const name of ['brokenImages', 'overflow', 'overlaps', 'suspectText']) {
    assert.equal(result[name].count, 60, name);
    assert.equal(result[name].items.length, 50, name);
  }
  assert.equal(result.a11y.violations[0].nodes.length, 50);
  const capped = summarize(JSON.stringify({ ...probe, overlaps: { count: 75, items: items.slice(0, 50) } }), '', '');
  assert.equal(capped.overlaps.count, 75);
  assert.equal(capped.overlaps.items.length, 50);
  assert.equal(summarize(JSON.stringify({ ...probe, overlaps: items }), '', '').overlaps.count, 60);
});

test('degrades malformed a11y output to a recorded error', () => {
  assert.deepEqual(summarize(quoted(payload()), 'not json', '').a11y, { violations: null, error: 'a11y output is not JSON' });
  assert.deepEqual(summarize(quoted(payload()), '', '').a11y, { violations: null, error: 'a11y returned no output' });
  assert.deepEqual(summarize(quoted(payload()), JSON.stringify({ success: false, error: { message: 'no session' } }), '').a11y, { violations: null, error: 'no session' });
  assert.deepEqual(summarize(quoted(payload()), JSON.stringify({ violations: 'nope' }), '').a11y, { violations: null, error: 'invalid a11y JSON' });
});

test('normalizes page errors from plain text and structured output', () => {
  const plain = '✗ Error: first failure\n    at one.js:1:2\n✗ Uncaught TypeError: second failure\n    at two.js:3:4\n';
  assert.deepEqual(summarize(quoted(payload()), '', plain).pageErrors, ['Error: first failure\n    at one.js:1:2', 'Uncaught TypeError: second failure\n    at two.js:3:4']);
  const structured = JSON.stringify({ success: true, data: { errors: [{ text: 'Error: boom', line: 0 }, { text: 'Error: bang' }] } });
  assert.deepEqual(summarize(quoted(payload()), '', structured).pageErrors, ['Error: boom', 'Error: bang']);
  assert.deepEqual(summarize(quoted(payload()), '', '').pageErrors, []);
  assert.equal(summarize(quoted(payload()), '', null).pageErrors, null);
  assert.equal(summarize(quoted(payload()), '', '{"success":false,"error":"unavailable"}').pageErrors, null);
});

test('the probe source is a self-contained expression', () => {
  assert.match(PROBE_SOURCE, /^\(function screenProbe\(\)/);
  assert.match(PROBE_SOURCE, /JSON\.stringify\(/);
  assert.doesNotMatch(PROBE_SOURCE, /process\.|import\(/);
});

test('matches standalone object coercions without matching ordinary text', () => {
  assert.equal(SUSPECT_TEXT_PATTERN.test('[object Object]'), true);
  assert.equal(SUSPECT_TEXT_PATTERN.test('object Object'), false);
});

test('caps image sources while collecting probe facts', () => {
  const rect = { left: 0, top: 0, width: 10, height: 10 };
  const image = { nodeType: 1, tagName: 'IMG', complete: true, naturalWidth: 0, currentSrc: `data:image/png,${'a'.repeat(1_000_000)}`, getBoundingClientRect: () => rect };
  const document = { documentElement: image, body: null, querySelectorAll: selector => selector === '*' ? [image] : [] };
  const result = JSON.parse(runInNewContext(PROBE_SOURCE, { document, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }), location: { href: 'https://example.test/' }, innerWidth: 800, innerHeight: 600 }));
  assert.equal(result.brokenImages.items[0].src.length, 300);
  assert.equal(result.brokenImages.items[0].truncated, true);
});

test('rejects page or viewport changes after collection', () => {
  const probe = payload();
  assert.doesNotThrow(() => assertSamePage(probe, quoted({ url: probe.url, viewport: probe.viewport })));
  assert.throws(() => assertSamePage(probe, JSON.stringify({ url: 'https://other.test', viewport: probe.viewport })), /changed/);
  assert.throws(() => assertSamePage(probe, JSON.stringify({ url: probe.url, viewport: { width: 1, height: 800 } })), /changed/);
});

test('marks truncated accessibility targets', () => {
  const a11y = a11yEnvelope([{ id: 'x', nodes: [{ target: ['#' + 'a'.repeat(400)] }] }]);
  const violation = summarize(quoted(payload()), a11y, '').a11y.violations[0];
  assert.equal(violation.nodes[0].length, 300);
  assert.equal(violation.truncated, true);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'shakedown-probe-'));
  mkdirSync(join(root, 'evidence'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function run(args, cwd) {
  return spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8' });
}

// The fixture server lives in this process, so browser work must not block the event loop.
function exec(command, args, options = {}) {
  return new Promise(done => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.on('error', error => done({ status: 1, stdout, stderr: error.message }));
    child.on('close', status => done({ status, stdout, stderr }));
  });
}

test('argument validation fails before touching the browser', t => {
  const root = fixture(t);
  const none = run([], root);
  assert.notEqual(none.status, 0);
  assert.match(none.stderr, /missing --session/);
  assert.match(none.stderr, /Usage: node screen-probe\.mjs/);
  assert.notEqual(run(['--out', 'evidence/probe.json'], root).status, 0);
  assert.notEqual(run(['--session', 'probe'], root).status, 0);
  const absolute = run(['--session', 'probe', '--out', '/tmp/probe.json'], root);
  assert.notEqual(absolute.status, 0);
  assert.match(absolute.stderr, /relative to the run directory/);
  const escape = run(['--session', 'probe', '--out', '../probe.json'], root);
  assert.notEqual(escape.status, 0);
  assert.match(escape.stderr, /stay inside the run directory/);
  const missing = run(['--session', 'probe', '--out', 'missing/probe.json'], root);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /directory does not exist/);
  const unknown = run(['--session', 'probe', '--out', 'evidence/probe.json', '--extra', 'x'], root);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown argument --extra/);
  assert.notEqual(run(['--session', 'bad name', '--out', 'evidence/probe.json'], root).status, 0);
  const outside = mkdtempSync(join(tmpdir(), 'shakedown-outside-'));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  const external = join(outside, 'result.json');
  writeFileSync(external, 'unchanged');
  symlinkSync(outside, join(root, 'link'));
  symlinkSync(external, join(root, 'evidence', 'link.json'));
  assert.match(run(['--session', 'probe', '--out', 'link/result.json'], root).stderr, /inside the run directory/);
  assert.match(run(['--session', 'probe', '--out', 'evidence/link.json'], root).stderr, /symlink/);
  assert.equal(readFileSync(external, 'utf8'), 'unchanged');
});

test('probes the rendered fixture end to end', { skip: process.env.SHAKEDOWN_BROWSER !== '1' && 'set SHAKEDOWN_BROWSER=1 with a local agent-browser' }, async t => {
  const { startFixture } = await import('../../../../fixture/server.mjs');
  const fixtureServer = await startFixture();
  const session = `probe-${process.pid}`;
  const root = fixture(t);
  t.after(async () => {
    await exec(ab, ['--session', session, 'close']);
    await fixtureServer.stop();
  });
  const opened = await exec(ab, ['--session', session, 'open', `${fixtureServer.origin}/`]);
  assert.equal(opened.status, 0, opened.stderr);
  const result = await exec(process.execPath, [script, '--session', session, '--out', 'evidence/probe-home-1280.json'], { cwd: root });
  assert.equal(result.status, 0, result.stderr);
  const probe = JSON.parse(readFileSync(join(root, 'evidence/probe-home-1280.json'), 'utf8'));
  assert.equal(probe.schema, 1);
  assert.equal(probe.url, `${fixtureServer.origin}/`);
  assert.ok(probe.viewport.width > 0 && probe.viewport.height > 0);
  for (const name of ['brokenImages', 'overflow', 'overlaps', 'suspectText']) {
    assert.ok(Array.isArray(probe[name].items), name);
    assert.ok(Number.isInteger(probe[name].count), name);
  }
  assert.ok(Array.isArray(probe.a11y.violations));
  assert.ok(Array.isArray(probe.pageErrors));
});
