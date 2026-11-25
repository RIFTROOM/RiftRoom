// Proves that the production web bundle keeps the 3D stack out of the initial load (Stage 3 PR C):
// the entry chunk and everything it imports statically must not contain Three.js; Three.js may only
// live in chunks reached through dynamic import() (the lazy <Rift variant="hero"> scene).
// Usage: node scripts/check-web-bundle.mjs [distDir]   (run after `vite build`)
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'apps/web/dist');
const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'));
const THREE_MARKERS = ['WebGLRenderer', 'THREE.WebGLRenderer', 'three.module'];

const initial = new Set();
const visit = (key) => {
  if (initial.has(key)) return;
  initial.add(key);
  for (const next of manifest[key]?.imports ?? []) visit(next);
};
for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);

const hasThree = (file) => {
  const code = readFileSync(join(dist, file), 'utf8');
  return THREE_MARKERS.some((marker) => code.includes(marker));
};

const problems = [...initial].filter((key) => hasThree(manifest[key].file)).map((key) => manifest[key].file);
const lazyThree = Object.entries(manifest)
  .filter(([key, chunk]) => !initial.has(key) && chunk.file.endsWith('.js') && hasThree(chunk.file))
  .map(([, chunk]) => chunk.file);

if (problems.length > 0) {
  console.error(`ERROR: Three.js found in initial chunks: ${problems.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`Web bundle: initial chunks are free of Three.js; lazy 3D chunk(s): ${lazyThree.join(', ') || 'none'}`);
}
