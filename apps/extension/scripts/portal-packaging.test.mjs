// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const scripts = dirname(fileURLToPath(import.meta.url));
function fixture(t, portal = true) {
  const outer = mkdtempSync(join(tmpdir(), 'clipper-packaging-test-')), root = join(outer, 'repo');
  t.after(() => rmSync(outer, {recursive:true,force:true}));
  const put = (path, text) => { mkdirSync(dirname(join(root,path)), {recursive:true}); writeFileSync(join(root,path),text); };
  put('apps/extension/scripts/.keep','');
  for (const script of ['build-portal.mjs','package-local.mjs']) cpSync(join(scripts,script),join(root,'apps/extension/scripts',script));
  if (portal) {
    put('apps/customer-portal/package.json',JSON.stringify({private:true,scripts:{'build:extension':'node emit.mjs'}}));
    put('apps/customer-portal/package-lock.json',JSON.stringify({name:'synthetic',lockfileVersion:3,packages:{}}));
    put('apps/customer-portal/src/main.ts','export const synthetic = true;');
    put('apps/customer-portal/emit.mjs',`import {mkdirSync,writeFileSync} from 'node:fs';import {join} from 'node:path';const output=process.argv[process.argv.indexOf('--outDir')+1];mkdirSync(join(output,'assets'),{recursive:true});writeFileSync(join(output,'index.html'),'<script src="./assets/app.js"></script>');writeFileSync(join(output,'assets/app.js'),'export const ready=true;');`);
  }
  const run = (script, extraEnv = {}) => spawnSync(process.execPath,[join(root,'apps/extension/scripts',script)],{cwd:root,encoding:'utf8',env:{...process.env,TYH_PORTAL_SOURCE:'',...extraEnv}});
  return {root,outer,put,run};
}
function command(root,cmd,args) {
  const result=spawnSync(cmd,args,{cwd:root,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  return result.stdout;
}
test('builds only the repository portal when no sibling checkout exists',t=>{
  const f=fixture(t);const result=f.run('build-portal.mjs');assert.equal(result.status,0,result.stderr);
  assert.ok(existsSync(join(f.root,'apps/extension/dist/portal/assets/app.js')));
  assert.equal(existsSync(join(f.outer,'TYH-Customer-Portal')),false);
});
test('rejects an external source override before it can supply a build',t=>{
  const f=fixture(t);const result=f.run('build-portal.mjs',{TYH_PORTAL_SOURCE:join(f.outer,'external')});
  assert.notEqual(result.status,0);assert.match(result.stderr,/no longer supported/);
  assert.equal(existsSync(join(f.root,'artifacts/portal-extension-build')),false);
});
test('missing in-repository source fails rather than falling back to a sibling',t=>{
  const f=fixture(t,false);mkdirSync(join(f.outer,'TYH-Customer-Portal'));
  const result=f.run('build-portal.mjs');assert.notEqual(result.status,0);assert.match(result.stderr,/Missing repository apps\/customer-portal/);
});
test('rejects a portal symlink leading outside the repository',t=>{
  const f=fixture(t);const external=join(f.outer,'external');cpSync(join(f.root,'apps/customer-portal'),external,{recursive:true});rmSync(join(f.root,'apps/customer-portal'),{recursive:true});symlinkSync(external,join(f.root,'apps/customer-portal'),'dir');
  const result=f.run('build-portal.mjs');assert.notEqual(result.status,0);assert.match(result.stderr,/physical directory/);
});
function committedFixture(t) {
  const f=fixture(t);f.put('LICENSE','Synthetic test license fixture');f.put('docs/TYH_CAPTURE.md','Synthetic fixture documentation');
  f.put('.gitignore','artifacts/\napps/extension/dist/\n');
  f.put('apps/extension/dist/manifest.json',JSON.stringify({manifest_version:3,name:'Synthetic fixture'}));
  f.put('apps/extension/dist/portal/index.html','<p>synthetic fixture</p>');
  command(f.root,'git',['init','-q']);command(f.root,'git',['add','.']);
  const commit=()=>command(f.root,'git',['-c','user.name=Local build test','-c','user.email=local-test@example.invalid','commit','-qm','synthetic fixture']);
  commit();return {...f,commit};
}
test('source distribution is a single committed tree including the Vue sources and lockfile',t=>{
  const f=committedFixture(t),result=f.run('package-local.mjs');assert.equal(result.status,0,result.stderr);
  const list=command(f.root,'tar',['-tzf','artifacts/bugtags-source.tar.gz']);
  assert.match(list,/opencapture-extension\/apps\/customer-portal\/src\/main.ts/);assert.match(list,/opencapture-extension\/apps\/customer-portal\/package-lock.json/);
  assert.doesNotMatch(list,/(^|\n)TYH-Customer-Portal\//);
  const metadata=JSON.parse(command(f.root,'tar',['-xOzf','artifacts/bugtags-source.tar.gz','SOURCE.json']));
  assert.equal(metadata.portalWorkingTreeSnapshot,false);assert.equal(metadata.clipperCommit,metadata.portalCommit);assert.ok(metadata.portalInputSha256['src/main.ts']);
});
test('committed portal environment files cannot enter the source distribution',t=>{
  const f=committedFixture(t);f.put('apps/customer-portal/.env','SYNTHETIC_NOT_A_SECRET=true');command(f.root,'git',['add','.']);f.commit();
  const result=f.run('package-local.mjs');assert.notEqual(result.status,0);assert.match(result.stderr,/Unsafe committed portal source/);assert.equal(existsSync(join(f.root,'artifacts/bugtags-source.tar.gz')),false);
});
