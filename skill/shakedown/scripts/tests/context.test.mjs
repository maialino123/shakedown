import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const script = resolve('skill/shakedown/scripts/context.mjs');
const git = (repo, ...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
test('git context includes real revisions and source changes but excludes artifact root and ignored caches', t => {
 const repo = mkdtempSync(join(tmpdir(), 'tp-context-')); t.after(() => rmSync(repo, {recursive:true, force:true}));
 git(repo, 'init', '-q'); git(repo, 'config', 'user.email', 'test@example.test'); git(repo, 'config', 'user.name', 'Test');
 writeFileSync(join(repo,'.gitignore'), 'node_modules/\n'); writeFileSync(join(repo,'old name.txt'),'base'); git(repo,'add','.'); git(repo,'commit','-qm','base');
 const base = git(repo,'rev-parse','HEAD'); git(repo,'checkout','-qb','feature'); git(repo,'mv','old name.txt','new 名.txt'); git(repo,'commit','-qm','rename');
 writeFileSync(join(repo,'new 名.txt'),'dirty'); writeFileSync(join(repo,'untracked.txt'),'hello');
 mkdirSync(join(repo,'artifacts/shakedown/run'),{recursive:true}); mkdirSync(join(repo,'node_modules/.vite/deps'),{recursive:true});
 const out = join(repo,'artifacts/shakedown/run/context.json'); const args = [script,'--repo',repo,'--operation','pr','--base',base,'--artifacts',join(repo,'artifacts/shakedown'),'--out',out];
 const run = () => { const p = spawnSync(process.execPath,args,{encoding:'utf8'}); assert.equal(p.status,0,p.stderr); return JSON.parse(readFileSync(out)); };
 const first = run(); assert.equal(first.head,git(repo,'rev-parse','HEAD')); assert.equal(first.merge_base,base); assert.ok(first.changed_files.some(f => JSON.stringify(f).includes('new 名.txt'))); assert.ok(first.changed_files.some(f => JSON.stringify(f).includes('untracked.txt')));
 assert.equal(first.artifacts, realpathSync(join(repo,'artifacts/shakedown')));
 writeFileSync(join(repo,'artifacts/shakedown/map.json'),'map'); writeFileSync(join(repo,'node_modules/.vite/deps/cache'),'cache'); assert.equal(run().diff_digest,first.diff_digest);
 writeFileSync(join(repo,'untracked.txt'),'changed'); assert.notEqual(run().diff_digest,first.diff_digest);
});
test('PR requires Git and base while non-Git explore is explicitly unavailable', t => {
 const repo = mkdtempSync(join(tmpdir(),'tp-nogit-')); t.after(()=>rmSync(repo,{recursive:true,force:true})); const out=join(repo,'qa/run/context.json');
 const args=['--repo',repo,'--artifacts',join(repo,'qa'),'--out',out];
 let p=spawnSync(process.execPath,[script,...args,'--operation','pr'],{encoding:'utf8'}); assert.notEqual(p.status,0);
 p=spawnSync(process.execPath,[script,...args,'--operation','explore'],{encoding:'utf8'}); assert.equal(p.status,0,p.stderr); const c=JSON.parse(readFileSync(out)); assert.equal(c.head,null); assert.equal(c.diff_status,'unavailable'); assert.equal(c.source_map_reuse,false);
});

test('staged deletions and verified installed outputs are distinguished from user files', t => {
 const repo=mkdtempSync(join(tmpdir(),'tp-install-')); t.after(()=>rmSync(repo,{recursive:true,force:true}));
 git(repo,'init','-q'); git(repo,'config','user.email','test@example.test'); git(repo,'config','user.name','Test');
 writeFileSync(join(repo,'delete me'),'x'); git(repo,'add','.'); git(repo,'commit','-qm','base'); const base=git(repo,'rev-parse','HEAD'); git(repo,'rm','-q','delete me');
 const installed=join(repo,'.agents/skills/shakedown'); mkdirSync(installed,{recursive:true});
 writeFileSync(join(installed,'SKILL.md'),'installed');
 const sha=createHash('sha256').update('installed').digest('hex');
 writeFileSync(join(installed,'install-stamp.json'),JSON.stringify({version:1,canonical:{'SKILL.md':sha},outputs:{}}));
 const out=join(repo,'qa/run/context.json'), args=[script,'--repo',repo,'--operation','pr','--base',base,'--artifacts',join(repo,'qa'),'--out',out];
 const run=()=>{const p=spawnSync(process.execPath,args,{encoding:'utf8'}); assert.equal(p.status,0,p.stderr); return JSON.parse(readFileSync(out));};
 const first=run(); assert.ok(first.changed_files.includes('delete me')); assert.ok(!first.changed_files.some(x=>x.includes('SKILL.md')));
 writeFileSync(join(installed,'install-stamp.json'),JSON.stringify({version:2,canonical:{'SKILL.md':sha},outputs:{}}));
 const v2=run(); assert.ok(!v2.changed_files.some(x=>x.includes('SKILL.md'))); assert.equal(v2.diff_digest,first.diff_digest);
 writeFileSync(join(installed,'user-file.txt'),'user'); assert.notEqual(run().diff_digest,first.diff_digest);
});

test('owned installation dependencies do not dirty a root-ignored repository', t => {
 const repo=mkdtempSync(join(tmpdir(),'tp-deps-')); t.after(()=>rmSync(repo,{recursive:true,force:true}));
 git(repo,'init','-q'); git(repo,'config','user.email','test@example.test'); git(repo,'config','user.name','Test');
 writeFileSync(join(repo,'.gitignore'),'/node_modules/\n'); git(repo,'add','.'); git(repo,'commit','-qm','base');
 const installed=join(repo,'.agents/skills/shakedown'); mkdirSync(join(installed,'node_modules/pkg'),{recursive:true});
 writeFileSync(join(installed,'SKILL.md'),'installed'); writeFileSync(join(installed,'node_modules/pkg/index.js'),'dependency');
 const sha=createHash('sha256').update('installed').digest('hex');
 writeFileSync(join(installed,'install-stamp.json'),JSON.stringify({version:2,canonical:{'SKILL.md':sha},outputs:{}}));
 const out=join(repo,'qa/run/context.json'), args=[script,'--repo',repo,'--operation','explore','--artifacts',join(repo,'qa'),'--out',out];
 const run=()=>{const p=spawnSync(process.execPath,args,{encoding:'utf8'}); assert.equal(p.status,0,p.stderr); return JSON.parse(readFileSync(out));};
 assert.equal(run().dirty,false);
 writeFileSync(join(installed,'user-file.txt'),'user'); assert.ok(run().changed_files.includes('.agents/skills/shakedown/user-file.txt'));
 writeFileSync(join(installed,'SKILL.md'),'modified'); assert.ok(run().changed_files.some(x=>x.includes('node_modules/pkg/index.js')));
});
