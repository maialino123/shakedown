// Fixture delivery tests: built-in modules only (no Playwright, no phase 01 package).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtureDir = path.resolve(here, '..', 'fixture');
const file = (name) => path.join(fixtureDir, name);
const read = (name) => fs.readFileSync(file(name), 'utf8');

const AGENT_FACING = ['index.html', 'clean.html', 'styles.css', 'app.js', 'requirements.md'];
const PAGES = ['index.html', 'clean.html'];

function requireFiles(names) {
  for (const name of names) {
    assert.ok(fs.existsSync(file(name)), `fixture file missing: ${name}`);
  }
}

async function loadServer() {
  assert.ok(fs.existsSync(file('server.mjs')), 'fixture/server.mjs must exist');
  return import(pathToFileURL(file('server.mjs')).href);
}

function request(origin, pathname, { method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(origin);
    const req = http.request(
      { host: url.hostname, port: url.port, path: pathname, method, agent: false, headers: { connection: 'close' } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

const started = [];
after(async () => {
  for (const handle of started) await handle.stop().catch(() => {});
});

async function startOne() {
  const mod = await loadServer();
  assert.equal(typeof mod.startFixture, 'function', 'server.mjs must export startFixture');
  const handle = await mod.startFixture({ port: 0 });
  started.push(handle);
  return handle;
}

test('server starts on an ephemeral loopback port and serves allowlisted routes', async () => {
  const handle = await startOne();
  assert.equal(typeof handle.stop, 'function');
  assert.ok(Number.isInteger(handle.port) && handle.port > 0, 'actual port is reported');
  assert.equal(handle.origin, `http://127.0.0.1:${handle.port}`);

  const index = await request(handle.origin, '/');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /^text\/html/);
  assert.match(index.body, /<title>Shakedown Fixture<\/title>/);

  const clean = await request(handle.origin, '/clean.html');
  assert.equal(clean.status, 200);
  assert.match(clean.headers['content-type'], /^text\/html/);
  assert.match(clean.body, /<title>Shakedown Clean<\/title>/);
  assert.notEqual(index.body, clean.body, 'seeded and clean routes are distinct');

  const css = await request(handle.origin, '/styles.css');
  assert.equal(css.status, 200);
  assert.match(css.headers['content-type'], /^text\/css/);

  const js = await request(handle.origin, '/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers['content-type'], /^text\/javascript/);
});

test('server binds loopback only and rejects traversal, non-allowlisted files and non-GET methods', async () => {
  const handle = await startOne();
  const blocked = [
    '/../server.mjs',
    '/%2e%2e/server.mjs',
    '/..%2fground-truth.json',
    '/%2e%2e%2f%2e%2e%2fREADME.md',
    '/ground-truth.json',
    '/requirements.md',
    '/server.mjs',
    '/render.mjs',
    '/nope.html',
    '/%00',
    '/app.js/../../README.md',
  ];
  for (const p of blocked) {
    const res = await request(handle.origin, p);
    assert.ok([400, 403, 404].includes(res.status), `${p} must be rejected, got ${res.status}`);
    assert.doesNotMatch(res.body, /evaluator-only|startFixture|createServer/, `${p} leaked a file`);
  }
  const post = await request(handle.origin, '/', { method: 'POST' });
  assert.equal(post.status, 405);
});

test('stop closes the listener', async () => {
  const mod = await loadServer();
  const handle = await mod.startFixture({ port: 0 });
  const origin = handle.origin;
  await handle.stop();
  await assert.rejects(() => request(origin, '/'), /ECONNREFUSED/);
  await handle.stop();
});

test('server can run as a CLI and exits on SIGTERM', async () => {
  assert.ok(fs.existsSync(file('server.mjs')), 'fixture/server.mjs must exist');
  const child = spawn(process.execPath, [file('server.mjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const origin = await new Promise((resolve, reject) => {
      let out = '';
      const timer = setTimeout(() => reject(new Error(`CLI did not report a listening origin: ${out}`)), 10_000);
      child.stdout.on('data', (chunk) => {
        out += chunk;
        const m = out.match(/fixture listening (http:\/\/127\.0\.0\.1:\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      child.on('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`CLI exited early (${code}): ${out}`));
      });
    });
    const res = await request(origin, '/clean.html');
    assert.equal(res.status, 200);
  } finally {
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill('SIGTERM');
    await exited;
  }
});

test('server is zero-dependency: only node: builtins are imported', () => {
  assert.ok(fs.existsSync(file('server.mjs')), 'fixture/server.mjs must exist');
  const source = read('server.mjs');
  const specs = [...source.matchAll(/(?:import\s[^'"]*from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(specs.length > 0, 'server imports at least one builtin');
  for (const spec of specs) assert.match(spec, /^node:/, `non-builtin import: ${spec}`);
  assert.doesNotMatch(source, /require\(|playwright|agentkit|\bak\b|omp/i);
});

test('both pages carry stable selectors for every control family and the safe journey', () => {
  requireFiles(PAGES);
  const shared = [
    // overflow, overlap, clipped text
    'plan-usage', 'cta-area', 'upgrade-btn', 'promo-chip', 'invoice-ref-1043',
    // contrast
    'help-note', 'footer-note', 'hero-title',
    // hex, technical error, numbers
    'payout-ref-a', 'payout-ref-b', 'activity-status', 'invoice-list', 'balance-total', 'hero-ring',
    // journey
    'filters', 'empty-state', 'clear-filter', 'detail-panel', 'close-details', 'refresh-btn',
    'sync-error', 'retry-btn', 'sync-status',
  ];
  for (const page of PAGES) {
    const html = read(page);
    for (const id of shared) {
      assert.match(html, new RegExp(`\\sid="${id}"`), `${page} is missing #${id}`);
    }
    for (const filter of ['all', 'paid', 'overdue', 'disputed']) {
      assert.match(html, new RegExp(`data-filter="${filter}"`), `${page} missing filter ${filter}`);
    }
    assert.match(html, /data-details="1041"/, `${page} missing details trigger`);
    assert.match(html, /href="\/styles\.css"/);
    assert.match(html, /src="\/app\.js"/);
  }
  assert.match(read('index.html'), /<title>Shakedown Fixture<\/title>/);
  assert.match(read('clean.html'), /<title>Shakedown Clean<\/title>/);
});

test('requirements and evaluator ground truth exist separately with no embedded finding list', () => {
  requireFiles(['requirements.md', 'ground-truth.json']);
  const requirements = read('requirements.md');
  const ids = [...requirements.matchAll(/^### (REQ-[A-Z]+-\d{3})$/gm)].map((m) => m[1]);
  assert.ok(ids.length >= 7, 'at least seven stable requirement IDs');
  assert.equal(new Set(ids).size, ids.length, 'requirement IDs are unique');
  const quoted = requirements.split('\n').filter((l) => l.startsWith('> '));
  assert.ok(quoted.length >= ids.length, 'every requirement has a quoted excerpt');

  const truth = JSON.parse(read('ground-truth.json'));
  assert.equal(truth.evaluator_only, true, 'ground truth declares itself evaluator-only');
  assert.ok(Array.isArray(truth.controls) && truth.controls.length >= 14, 'controls are listed');

  const forbidden = /ground[- ]?truth|evaluator|seeded|defect|expected finding|finding[- ]id|\bbug\b|\bpositive\b|\bnegative\b|false positive/i;
  for (const name of AGENT_FACING) {
    const text = read(name);
    assert.doesNotMatch(text, forbidden, `${name} leaks evaluator vocabulary`);
    for (const control of truth.controls) {
      assert.ok(!text.includes(control.id), `${name} contains control id ${control.id}`);
    }
  }
});

test('fixture is local-only: no external references, submissions, signers or funds', () => {
  requireFiles(['index.html', 'clean.html', 'styles.css', 'app.js']);
  for (const name of ['index.html', 'clean.html', 'styles.css', 'app.js']) {
    const text = read(name);
    assert.doesNotMatch(text, /https?:\/\//i, `${name} references an external URL`);
    assert.doesNotMatch(text, /@import|<form|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|window\.open|location\.(href|assign|replace)|\beval\s*\(|new Function|ethereum|signTransaction|eth_/i, `${name} has a forbidden capability`);
  }
  for (const name of PAGES) {
    for (const m of read(name).matchAll(/\shref="([^"]*)"/g)) {
      assert.ok(m[1].startsWith('#') || m[1] === '/styles.css' || m[1] === 'data:,', `${name}: non-local href ${m[1]}`);
    }
  }
});

test('server CLI starts when launched through a directory symlink', async () => {
  assert.ok(fs.existsSync(file('server.mjs')), 'fixture/server.mjs must exist');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-fixture-link-'));
  const link = path.join(dir, 'fixture-link');
  fs.symlinkSync(fixtureDir, link, 'dir');
  const child = spawn(process.execPath, [path.join(link, 'server.mjs'), '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { err += c; });
  try {
    const deadline = Date.now() + 10_000;
    let origin = null;
    while (!origin && Date.now() < deadline && child.exitCode === null) {
      origin = out.match(/fixture listening (http:\/\/127\.0\.0\.1:\d+)/)?.[1] ?? null;
      if (!origin) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(origin, `server did not report readiness through the symlink (exit ${child.exitCode}); stdout=${JSON.stringify(out)} stderr=${JSON.stringify(err)}`);
    const res = await request(origin, '/');
    assert.equal(res.status, 200);
    assert.match(res.body, /Shakedown Fixture/);
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
