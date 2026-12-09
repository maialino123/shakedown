import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { startFixture } from '../fixture/server.mjs';
import { evalArgs, measurementResponse, parseArgs, probeExpression, resolveOutPath } from '../skill/shakedown/scripts/measure.mjs';
import { writeArtifact } from '../skill/shakedown/scripts/artifact-out.mjs';
import { browserSkip } from './support/browser.mjs';

test('seven real browser probes retain controls, geometry and compositing caveats', { skip: browserSkip(process.env.SHAKEDOWN_TEST_SKILL_DIR) }, async () => {
  const skill = process.env.SHAKEDOWN_TEST_SKILL_DIR || resolve('skill/shakedown');
  const ab = join(skill, 'scripts/ab'), session = `tp-v4-p04-${randomUUID()}`;
  const fixture = await startFixture();
  const evidence = [];
  const dir = await mkdtemp(join(tmpdir(), 'tp-v4-measure-'));
  const command = (args, input) => new Promise((resolvePromise, reject) => {
    const child = spawn(ab, ['--session', session, '--json', ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', code => {
      if (code !== 0) return reject(new Error(`${args.join(' ')}: ${stderr || stdout}`));
      try {
        const response = JSON.parse(stdout);
        if (!response.success) throw new Error(response.error || 'browser command failed');
        resolvePromise(response);
      } catch (error) { reject(error); }
    });
    child.stdin.end(input);
  });
  const evaluate = async expression => (await command(['eval', '--stdin'], expression)).data.result;
  const measure = async (options, state, viewport) => {
    const expression = probeExpression(options);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'probe.js'), expression);
    const response = await command(['eval', '--stdin'], expression);
    const result = response.data.result;
    evidence.push({ check_id: options.probe, state, viewport, response });
    return result.measurements;
  };
  try {
    const cases = [
      ['horizontal-overflow', '#plan-usage', null, 'overflow_px', v => v > 0, v => v === 0],
      ['element-overlap', '#upgrade-btn', '#promo-chip', 'intersection_area', v => v > 0, v => v === 0],
      ['text-clipping', '#invoice-ref-1043', null, 'scroll_delta', v => v > 0, v => v === 0],
      ['contrast', '#help-note', null, 'contrast_ratio', v => v < 2, v => v >= 4.5],
      ['unlinked-hex', '#payout-ref-a', null, 'pattern_count', v => v === 1, v => v === 0],
      ['technical-error', '#activity-status', null, 'pattern_count', v => v === 1, v => v === 0],
      ['number-format', '#invoice-list', null, 'pattern_count', v => v === 1, v => v === 0],
    ];
    await command(['open', fixture.origin]);
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      await command(['set', 'viewport', String(width), String(height)]);
      for (const state of ['seeded', 'clean']) {
        await command(['open', state === 'seeded' ? fixture.origin : `${fixture.origin}/clean.html`]);
        for (const [probe, selector, otherSelector, field, positive, negative] of cases) {
          const result = await measure({ probe, selector, otherSelector }, state, { width, height });
          assert.ok((state === 'seeded' ? positive : negative)(result[field]), `${state} ${width} ${probe}: ${JSON.stringify(result)}`);
          if (probe === 'horizontal-overflow') assert.equal(Math.round(result.overflow_px), state === 'seeded' ? 80 : 0);
          if (probe === 'element-overlap') assert.equal(Math.round(result.intersection_area), state === 'seeded' ? 400 : 0);
        }
      }
    }
    await command(['open', fixture.origin]);
    assert.equal((await measure({ probe: 'contrast', selector: '#hero-title' }, 'seeded', { width: 390, height: 844 })).contrast_supported, false);
    for (const effect of ['opacity:0.1', 'filter:brightness(0.1)', 'mix-blend-mode:difference', 'backdrop-filter:blur(1px)', 'background-image:linear-gradient(white,black)', '']) {
      await evaluate(`document.body.innerHTML = ${JSON.stringify(`<div style="${effect}"><span id="text" style="color:black;background:white">Read me</span></div>`)}`);
      const result = await measure({ probe: 'contrast', selector: '#text' }, effect || 'plain', { width: 390, height: 844 });
      assert.equal(result.contrast_supported, !effect);
      assert.equal(result.contrast_ratio, effect ? null : 21);
    }
    await assert.rejects(evaluate(probeExpression({ probe: 'text-clipping', selector: '.missing' })), /exactly one/);
    await evaluate('document.body.innerHTML = \"<div></div><div></div><span id=hidden style=display:none></span>\"');
    await assert.rejects(evaluate(probeExpression({ probe: 'text-clipping', selector: 'div' })), /exactly one/);
    const hidden = await measure({ probe: 'element-overlap', selector: '#hidden', otherSelector: 'body' }, 'hidden', { width: 390, height: 844 });
    assert.equal(hidden.first, null);
    assert.equal(hidden.intersection_area, 0);
    await assert.rejects(evaluate(probeExpression({ probe: 'element-overlap', selector: 'body', otherSelector: '.missing' })), /exactly one/);
    await writeFile(join(dir, 'measurements.json'), JSON.stringify(evidence, null, 2) + '\n');
  } finally {
    try { await command(['close']); } finally { await fixture.stop(); }
  }
});

test('measure CLI keeps the expression output and validates --session/--out without a browser', async () => {
  const cli = fileURLToPath(new URL('../skill/shakedown/scripts/measure.mjs', import.meta.url));
  const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
  const selector = '#plan-usage';
  const expression = probeExpression({ probe: 'horizontal-overflow', selector });
  const printed = run(['--probe', 'horizontal-overflow', '--selector', selector]);
  assert.equal(printed.status, 0, printed.stderr);
  assert.equal(printed.stdout.trim(), expression);

  assert.deepEqual(parseArgs(['--probe', 'contrast', '--selector', '#x']), { '--probe': 'contrast', '--selector': '#x' });
  assert.deepEqual(parseArgs(['--help']), { help: true });
  assert.throws(() => parseArgs(['--session', 'tp']), /required together/);
  assert.throws(() => parseArgs(['--out', 'x.json']), /required together/);
  assert.throws(() => parseArgs(['--session', 'bad name', '--out', 'x.json']), /letters, numbers/);
  assert.throws(() => parseArgs(['--probe']), /invalid arguments/);
  assert.throws(() => parseArgs(['--session', '-option', '--out', 'x.json']), /cannot start/);
  assert.throws(() => parseArgs(['--probe', 'contrast', '--probe', 'contrast']), /duplicate/);

  const dir = await mkdtemp(join(tmpdir(), 'tp-measure-args-'));
  assert.equal(resolveOutPath('out.json', dir), join(dir, 'out.json'));
  assert.throws(() => resolveOutPath('/tmp/out.json', dir), /relative/);
  assert.throws(() => resolveOutPath('../out.json', dir), /inside the run directory/);
  assert.throws(() => resolveOutPath('missing/out.json', dir), /directory does not exist/);
  assert.throws(() => resolveOutPath('out.txt', dir), /\.json/);

  const args = evalArgs('tp-session', expression);
  assert.deepEqual(args.slice(0, 5), ['--session', 'tp-session', '--json', 'eval', '-b']);
  assert.equal(Buffer.from(args[5], 'base64').toString('utf8'), expression);

  const unsafe = run(['--probe', 'contrast', '--selector', '#x', '--session', 'tp', '--out', '../x.json']);
  assert.notEqual(unsafe.status, 0);
  assert.match(unsafe.stderr, /inside the run directory/);
});

test('measurement envelopes require success and a result', () => {
  assert.deepEqual(measurementResponse('{"success":true,"data":{"result":0}}').data.result, 0);
  for (const raw of ['bad', '{}', '{"success":false,"data":{"result":1}}', '{"success":true,"data":{}}']) {
    assert.throws(() => measurementResponse(raw));
  }
});

test('artifact paths reject symlink escapes and recheck when writing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tp-out-root-'));
  const outside = await mkdtemp(join(tmpdir(), 'tp-outside-'));
  const external = join(outside, 'result.json');
  await writeFile(external, 'unchanged');
  await symlink(outside, join(root, 'link'));
  await symlink(external, join(root, 'file.json'));
  assert.throws(() => resolveOutPath('link/result.json', root), /inside the run directory/);
  assert.throws(() => resolveOutPath('file.json', root), /symlink/);
  const target = resolveOutPath('later.json', root);
  await symlink(external, target);
  assert.throws(() => writeArtifact(target, 'changed', root), /symlink/);
  assert.equal(await readFile(external, 'utf8'), 'unchanged');
});

test('an earlier artifact is never overwritten by a later attempt', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tp-out-keep-'));
  const first = resolveOutPath('probe.json', root);
  writeArtifact(first, '{"success":true}', root);
  assert.throws(() => resolveOutPath('probe.json', root), /already exists/);
  assert.throws(() => writeArtifact(first, '{"success":false}', root), /already exists/);
  assert.equal(await readFile(first, 'utf8'), '{"success":true}');
});
