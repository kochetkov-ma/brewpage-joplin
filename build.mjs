// Bundles src/index.ts and writes publish/<id>.jpl (a tar) and publish/<id>.json.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { create } from 'tar';

process.chdir(import.meta.dirname);
const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'));
const jpl = `publish/${manifest.id}.jpl`;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

for (const dir of ['dist', 'publish']) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
}
await build({ entryPoints: ['src/index.ts'], outfile: 'dist/index.js', bundle: true, platform: 'node', format: 'iife', target: 'es2022' });
copyFileSync('src/manifest.json', 'dist/manifest.json');
// Fixed mtime: the same source gives the same archive hash.
await create({ file: jpl, cwd: 'dist', portable: true, strict: true, mtime: new Date(0) }, ['index.js', 'manifest.json']);

const hash = createHash('sha256').update(readFileSync(jpl)).digest('hex');
const info = { ...manifest, _publish_hash: `sha256:${hash}`, _publish_commit: `main:${git('rev-parse', 'HEAD')}` };
writeFileSync(`publish/${manifest.id}.json`, `${JSON.stringify(info, null, 2)}\n`);
