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
if (process.env.TYH_PORTAL_SOURCE) throw new Error('External portal sources are not supported; commit apps/customer-portal in this repository');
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
  const vue = join(clipper, 'apps/customer-portal');
  if (!existsSync(join(vue, 'package.json'))) throw new Error('The committed archive must include apps/customer-portal');
  const hashes = {};
  function inspectInput(relative = '') {
    const source = join(vue, relative), stat = lstatSync(source);
    if (stat.isSymbolicLink() || /(?:^|\/)\.env(?:\.|$)|\.(?:key|pem)$/i.test(relative)) throw new Error('Unsafe committed portal source input');
    if (relative.split('/').some(part => ['.git', 'node_modules', 'dist', 'dist-extension', 'test-results', 'playwright-report', 'artifacts', '.gstack'].includes(part) || part.startsWith('._') || part === '.DS_Store')) throw new Error('Portal archive contains dependencies, generated output or QA artifacts');
    if (stat.isDirectory()) {
      for (const child of readdirSync(source)) inspectInput(relative ? `${relative}/${child}` : child);
    } else {
      hashes[relative] = createHash('sha256').update(readFileSync(source)).digest('hex');
    }
  }
  // The single Git archive is now the complete corresponding source, including Vue.
  inspectInput();
  writeFileSync(join(temp, 'SOURCE.json'), JSON.stringify({
    clipperCommit: run('git', ['rev-parse', 'HEAD']),
    portalCommit: run('git', ['log', '-1', '--format=%H', '--', 'apps/customer-portal']),
    portalPath: 'opencapture-extension/apps/customer-portal',
    portalWorkingTreeSnapshot: false, portalInputSha256: hashes,
  }, null, 2));
  writeFileSync(join(temp, 'BUILD.md'), '# Local corresponding source\n\nAll Clipper and Vue inputs are committed in opencapture-extension. The portal lives in apps/customer-portal; no sibling repository, Git history, environment files or credentials are needed. Mock source/tests use synthetic fixtures and are excluded by the extension build target. SOURCE.json records the single repository commit and portal input SHA256 values.\n\nFrom opencapture-extension run npm run setup, then npm run build:extension. Each app uses its own committed package-lock.json. Node >=22.12, Rust wasm32-unknown-unknown and the exact wasm-bindgen version pinned in Cargo.toml are required; see docs/TYH_CAPTURE.md and docs/LOCAL_TESTING.md. No service on 5173 or any backend port is needed to build.\n');
  const sourceArchive = join(artifacts, 'bugtags-source.tar.gz');
  run('tar', ['-czf', sourceArchive, '-C', temp, 'opencapture-extension', 'SOURCE.json', 'BUILD.md']);
  cpSync(join(root, 'LICENSE'), join(dist, 'LICENSE'));
  cpSync(join(root, 'docs/TYH_CAPTURE.md'), join(dist, 'TYH_CAPTURE.md'));
  const zip = join(artifacts, 'bugtags-chrome.zip');
  rmSync(zip, { force: true });
  run('zip', ['-qr', zip, '.'], dist);
  writeFileSync(join(artifacts, 'delivery-sha256.json'), JSON.stringify(Object.fromEntries([zip, sourceArchive].map(path => [path.split('/').at(-1), createHash('sha256').update(readFileSync(path)).digest('hex')])), null, 2));
  console.log('Local Chrome ZIP and single-repository corresponding source refreshed.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
