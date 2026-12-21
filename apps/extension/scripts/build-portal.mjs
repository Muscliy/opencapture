// SPDX-License-Identifier: AGPL-3.0-or-later
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, lstatSync, mkdirSync, rmSync, cpSync, realpathSync } from 'node:fs';
import { resolve, dirname, join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
const extension = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(extension, '../..');
if (process.env.TYH_PORTAL_SOURCE) throw new Error('TYH_PORTAL_SOURCE is no longer supported: use the repository apps/customer-portal source');
const source = resolve(root, 'apps/customer-portal');
if (!existsSync(join(source, 'package.json'))) throw new Error('Missing repository apps/customer-portal source; no external portal fallback is allowed');
if (realpathSync(source) !== join(realpathSync(root), 'apps/customer-portal')) throw new Error('Portal source must be a physical directory inside this repository');
const staging = resolve(extension, '../../artifacts/portal-extension-build');
const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
if (!manifest.scripts?.['build:extension']) throw new Error('Vue source must provide build:extension; website/mock builds cannot substitute for the extension target');
// Build the repository-owned extension target; never consult a sibling checkout.
rmSync(staging, {recursive:true, force:true});
const buildEnv = { ...process.env };
if (process.env.TYH_PORTAL_NODE_BIN) buildEnv.PATH = `${process.env.TYH_PORTAL_NODE_BIN}${delimiter}${process.env.PATH ?? ''}`;
const build = spawnSync('npm', ['run', 'build:extension', '--', '--outDir', staging], {cwd:source, stdio:'inherit', env:buildEnv});
if (build.error) throw build.error;
if (build.status !== 0) throw new Error(`Portal extension build failed (${build.status})`);
if (!existsSync(join(staging, 'index.html'))) throw new Error('Portal build must output index.html and relative assets at the supplied outDir');
function validate(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry), stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error('Portal output must not contain symlinks');
    if (/^\.env(?:\.|$)/i.test(entry) || /\.(?:pem|key)$/i.test(entry)) throw new Error('Portal output contains a forbidden environment or key file');
    if (stat.isDirectory()) { validate(path); continue; }
    if (/\.(?:js|html|json|css)$/i.test(entry)) {
      const text = readFileSync(path, 'utf8');
      if (/demo-portal-key|demo-project-b|bugtags\.mock\.portal/.test(text)) throw new Error('Portal output contains mock fixtures');
    }
  }
}
validate(staging);
const html = readFileSync(join(staging, 'index.html'), 'utf8');
if (/<iframe\b|<script\b(?![^>]*\bsrc=)[^>]*>/i.test(html)) throw new Error('Portal entry must use local external scripts and no iframe');
if (/<(?:script|link)\b[^>]*(?:src|href)=["'](?:https?:|\/\/|\/)/i.test(html)) throw new Error('Portal entry assets must be relative and packaged');
const output = resolve(extension, process.env.TARGET_BROWSER === 'firefox' ? 'dist-firefox' : 'dist', 'portal');
rmSync(output, {recursive:true, force:true});mkdirSync(output, {recursive:true});cpSync(staging, output, {recursive:true});
console.log('portal: bundled the single-source Vue extension build into portal/index.html');
