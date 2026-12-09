import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('optional one-issue workflow reviews freshness, redaction and existing publication',()=>{
 const text=readFileSync('skill/shakedown/references/issue.md','utf8');
 for(const phrase of ['--issue','validate','freshness','PR head','redact','confirmed defect','publication.json','gh issue create','--body-file','uncertain','at most one']) assert.ok(text.toLowerCase().includes(phrase.toLowerCase()),phrase);
});
