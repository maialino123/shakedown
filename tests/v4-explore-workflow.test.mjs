import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const path = 'skill/shakedown/references/explore.md';
function workflow() { try { return readFileSync(path, 'utf8'); } catch { return ''; } }
test('exploration locks scope after fresh route and identity preflight', () => { const text = workflow(); assert.match(text, /fresh.*(?:route|URL)/i); assert.match(text, /(?:account|tenant).*role/i); assert.match(text, /one question at a time/i); assert.match(text, /(?:accept|lock).*(?:before|prior to).*deep/i); assert.match(text, /app.*(?:bounded|budget)/i); });
test('reuse is source knowledge, never a cached verdict or report', () => { const text = workflow(); assert.match(text, /domain-map\.mjs check/); assert.match(text, /inferred-source-only/); assert.match(text, /fresh.*(?:checks|coverage)/i); assert.match(text, /fresh report/i); assert.match(text, /snapshot.*map.*evidence/i); assert.match(text, /storybook.*(?:data|logic)/i); });
