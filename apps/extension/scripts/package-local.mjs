// SPDX-License-Identifier: AGPL-3.0-or-later
// Local distribution only: never signs, publishes or uploads.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(extension, '../..');
const portal = process.env.TYH_PORTAL_SOURCE ? resolve(process.env.TYH_PORTAL_SOURCE) : resolve(root, '../TYH-Customer-Portal');
const artifacts = join(root, 'artifacts');
const dist = join(extension, 'dist');
function run(command, args, cwd = root) {
  // macOS tar must not turn Finder metadata into extra public/._* assets.
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...process.env, COPYFILE_DISABLE: '1' } });
  if (result.error || result.status !== 0) throw new Error(`${command} failed: ${result.error?.message ?? result.stderr}`);
  return result.stdout.trim();
}
const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'));
if (manifest.host_permissions?.length || manifest.name.includes('E2E')) throw new Error('Refusing to package a test build');
if (!existsSync(join(dist, 'portal/index.html'))) throw new Error('Build the packaged portal first');
const temp = mkdtempSync(join(tmpdir(), 'clipper-source-'));
try {
  mkdirSync(artifacts, { recursive: true });
  // Clipper inputs must be committed so its corresponding source matches HEAD.
  if (run('git', ['status', '--porcelain', '--untracked-files=normal'])) throw new Error('Commit Clipper changes before packaging');
  run('git', ['archive', '--format=tar', `--output=${join(temp, 'clipper.tar')}`, 'HEAD']);
  const clipper = join(temp, 'opencapture-extension');
  mkdirSync(clipper);
  run('tar', ['-xf', join(temp, 'clipper.tar'), '-C', clipper]);
  const vue = join(temp, 'TYH-Customer-Portal');
  mkdirSync(vue);
  const hashes = {};
  function copyInput(relative) {
    const source = join(portal, relative), stat = lstatSync(source);
    if (stat.isSymbolicLink() || /(?:^|\/)\.env(?:\.|$)|\.(?:key|pem)$/i.test(relative)) throw new Error('Unsafe portal source input');
    if (stat.isDirectory()) {
      mkdirSync(join(vue, relative), { recursive: true });
      for (const child of readdirSync(source)) {
        if (child !== '.DS_Store' && !child.startsWith('._')) copyInput(`${relative}/${child}`);
      }
    } else {
      cpSync(source, join(vue, relative));
      hashes[relative] = createHash('sha256').update(readFileSync(source)).digest('hex');
    }
  }
  // Explicit build/test inputs, not the checkout, environment files or business documents.
  for (const input of ['src', 'public', 'tests', 'package.json', 'package-lock.json', 'index.html', 'env.d.ts', 'tsconfig.json', 'vite.config.ts', 'eslint.config.js', 'playwright.config.ts', 'README.md', 'LICENSE', 'LICENSE.md', 'NOTICE']) {
    if (existsSync(join(portal, input))) copyInput(input);
  }
  writeFileSync(join(temp, 'SOURCE.json'), JSON.stringify({
    clipperCommit: run('git', ['rev-parse', 'HEAD']),
    portalBaseCommit: run('git', ['rev-parse', 'HEAD'], portal),
    portalWorkingTreeSnapshot: true, portalInputSha256: hashes,
  }, null, 2));
  writeFileSync(join(temp, 'BUILD.md'), '# Local corresponding source\n\nThe Vue source is a read-only working-tree snapshot, including its extension adapter. Mock source/tests contain synthetic fixtures; the extension target excludes them. No environment files or credentials are included.\n\nInstall the existing locked dependencies with npm ci in both applications. Build from opencapture-extension/apps/extension using npm run build. Its sibling TYH-Customer-Portal provides build:extension. Node >=22.12, Rust wasm32-unknown-unknown, wasm-bindgen and the existing WASM toolchain are required; see the included project documentation. TYH_PORTAL_SOURCE may override the Vue path; TYH_PORTAL_NODE_BIN may select a Node architecture matching its installed dependencies.\n');
  const sourceArchive = join(artifacts, 'bugtags-source.tar.gz');
  run('tar', ['-czf', sourceArchive, '-C', temp, 'opencapture-extension', 'TYH-Customer-Portal', 'SOURCE.json', 'BUILD.md']);
  cpSync(join(root, 'LICENSE'), join(dist, 'LICENSE'));
  cpSync(join(root, 'docs/TYH_CAPTURE.md'), join(dist, 'TYH_CAPTURE.md'));
  const zip = join(artifacts, 'bugtags-chrome.zip');
  rmSync(zip, { force: true });
  run('zip', ['-qr', zip, '.'], dist);
  writeFileSync(join(artifacts, 'delivery-sha256.json'), JSON.stringify(Object.fromEntries([zip, sourceArchive].map(path => [path.split('/').at(-1), createHash('sha256').update(readFileSync(path)).digest('hex')])), null, 2));
  console.log('Local Chrome ZIP and combined Clipper/Vue corresponding source refreshed.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
