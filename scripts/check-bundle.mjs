import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const root = 'apps/web/dist/';
const manifest = JSON.parse(readFileSync(root + '.vite/manifest.json', 'utf8'));
const files = new Set(['registerSW.js']);
function visit(key) {
  const chunk = manifest[key];
  if (!chunk) throw new Error('Missing first-route chunk ' + key);
  if (files.has(chunk.file)) return;
  files.add(chunk.file);
  for (const name of chunk.imports ?? []) visit(name);
}
visit('index.html');
visit('apps/web/src/garden/GardenScreen.tsx');
visit('apps/web/src/main.tsx');
visit('apps/web/src/plan/startup.ts');
const bytes = [...files].reduce(
  (sum, file) => sum + gzipSync(readFileSync(root + file)).byteLength,
  0,
);
console.log('First-route JavaScript', bytes, 'of', 200 * 1024, 'gzip bytes');
if (bytes > 200 * 1024) throw new Error('First-route JavaScript exceeds 200 KB');
