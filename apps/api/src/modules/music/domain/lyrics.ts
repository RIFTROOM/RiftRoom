/*
 * The text of a track: LRC (`[mm:ss.xx] line`, a line may carry several times) or plain lines. Either every line has a
 * time or none has — a half-timed text would jump, so its times are dropped.
 */
export interface LyricsLine {
  readonly startMs: number | null;
  readonly text: string;
}

export interface Lyrics {
  readonly synced: boolean;
  readonly lines: readonly LyricsLine[];
}

/** More than any song; the text is sent whole. */
export const LYRICS_MAX_LENGTH = 20_000;

const TIME = /\[(\d{1,3}):([0-5]?\d)(?:[.:](\d{1,3}))?\]/g;
/** `[ar: …]`, `[offset: …]` and the like: about the file, not sung. */
const TAG = /^\[[a-z#]+:.*\]$/i;

/** null — there is not one line of text. */
export function parseLyrics(source: string): Lyrics | null {
  const rows = source
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .map((row) => row.trim())
    .filter((row) => !TAG.test(row));
  const lines = rows.map((row) => ({ times: [...row.matchAll(TIME)].map(millisecondsOf), text: row.replace(TIME, '').replace(/\s+/g, ' ').trim() }));
  if (!lines.some(({ text }) => text !== '')) return null;
  const written = lines.filter(({ times, text }) => times.length > 0 || text !== '');
  if (written.every(({ times }) => times.length > 0)) {
    const timed = written.flatMap(({ times, text }) => times.map((startMs) => ({ startMs, text })));
    return { synced: true, lines: timed.toSorted((a, b) => a.startMs - b.startMs) };
  }
  const first = lines.findIndex(({ text }) => text !== '');
  const last = lines.findLastIndex(({ text }) => text !== '');
  return { synced: false, lines: lines.slice(first, last + 1).map(({ text }) => ({ startMs: null, text })) };
}

function millisecondsOf([, minutes, seconds, fraction = '']: RegExpMatchArray): number {
  return Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0'));
}
