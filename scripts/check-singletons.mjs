// Rule F6 (PROJECT_STRUCTURE §3.2, ARCHITECTURE §6): objects that must exist once per tab are created only where the
// composition decides it, so no screen, widget or module can open a second realtime connection or a second engine.
// A call search over apps/web/src (definitions, type positions and imports do not count; tests may create their own).
// Usage: node scripts/check-singletons.mjs [rootDir]
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** factory → where a call is allowed (a path prefix or an exact file, relative to the repository root, `/` separated). */
export const SINGLETONS = Object.freeze({
  createRealtimeClient: ['apps/web/src/app/composition/'],
  createServerClock: ['apps/web/src/app/composition/'],
  createSocketIoSocket: ['apps/web/src/app/composition/'],
  createPlaybackModule: ['apps/web/src/app/composition/'],
  createPlaybackEngine: ['apps/web/src/modules/playback/playback.module.ts'],
});

const SOURCE = /\.(ts|tsx|mts|cts|js|jsx|mjs)$/;
const TEST = /(^|\/)(tests?|__tests__)\/|\.test\.[cm]?[jt]sx?$|(^|\/)fake-[^/]*$/;

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'dist') yield* files(path);
    } else if (SOURCE.test(entry.name)) yield path;
  }
}

/** Code without comments and string contents (so a mention in a comment or a message is not a call). */
function codeOf(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

/** Returns human-readable problems; an empty list means every singleton is created only where allowed. */
export function checkSingletons(rootDir) {
  const problems = [];
  const webSrc = join(rootDir, 'apps', 'web', 'src');
  let paths;
  try {
    paths = [...files(webSrc)];
  } catch {
    return problems;
  }
  for (const path of paths) {
    const file = relative(rootDir, path).split(sep).join('/');
    if (TEST.test(file)) continue;
    const code = codeOf(readFileSync(path, 'utf8'));
    for (const [factory, allowed] of Object.entries(SINGLETONS)) {
      // A call: the name followed by `(`, not preceded by `function `, `.` (a method of something else) or a letter.
      const calls = [...code.matchAll(new RegExp(`(?<![\\w$.])(?<!function\\s+)${factory}\\s*\\(`, 'g'))];
      if (calls.length === 0) continue;
      const isAllowed = allowed.some((place) => (place.endsWith('/') ? file.startsWith(place) : file === place));
      if (!isAllowed) problems.push(`${file}: ${factory}() may be called only in ${allowed.join(', ')} (rule F6)`);
      else if (calls.length > 1) problems.push(`${file}: ${factory}() is called ${calls.length} times — once per composition (rule F6)`);
    }
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(new URL('.', import.meta.url)), '..'));
  const problems = checkSingletons(root);
  if (problems.length > 0) {
    console.error(`check-singletons: ${problems.length} problem(s)\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
    process.exit(1);
  }
  console.log('check-singletons: ok');
}
