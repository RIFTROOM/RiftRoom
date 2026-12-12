// Rule F6 (PROJECT_STRUCTURE §3.2, ARCHITECTURE §6): objects that must exist once per tab are created only where the
// composition decides it, so no screen, widget or module can open a second realtime connection or a second engine.
// Rule F8 (PROJECT_STRUCTURE §3.3): the same for the audio element.
// A call search over apps/web/src and packages/ui/src (definitions, type positions and imports do not count; tests may create their own).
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

/** Rule F8: the tab's audio element is created by the playback drivers alone — a second one would be a second sound. */
export const AUDIO_ELEMENT_PLACE = 'apps/web/src/modules/playback/infrastructure/drivers/';
const AUDIO_ELEMENT = /\bnew\s+(?:(?:window|globalThis|self)\s*\.\s*)?Audio\s*\(|\bcreateElement(?:NS)?\s*\([^)]*['"`](?:audio|video)['"`]|<(?:audio|video)[\s/>]/;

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

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');

/** Code without comments and string contents (so a mention in a comment or a message is not a call). */
function codeOf(text) {
  return withoutComments(text).replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

/** Returns human-readable problems; an empty list means every singleton is created only where allowed. */
export function checkSingletons(rootDir) {
  const problems = [];
  const webSrc = join(rootDir, 'apps', 'web', 'src');
  const listed = (directory) => {
    try {
      return [...files(directory)];
    } catch {
      return [];
    }
  };
  // The widgets of @riftroom/ui are presentational: they create no factories, and no sound either (F8).
  for (const path of [...listed(webSrc), ...listed(join(rootDir, 'packages', 'ui', 'src'))]) {
    const file = relative(rootDir, path).split(sep).join('/');
    if (TEST.test(file)) continue;
    const text = readFileSync(path, 'utf8');
    if (!file.startsWith(AUDIO_ELEMENT_PLACE) && AUDIO_ELEMENT.test(withoutComments(text))) {
      problems.push(`${file}: an audio / video element may be created only in ${AUDIO_ELEMENT_PLACE} (rule F8)`);
    }
    const code = codeOf(text);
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
