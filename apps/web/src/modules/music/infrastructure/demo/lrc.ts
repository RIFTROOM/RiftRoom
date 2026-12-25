import type { Lyrics } from '../../domain/lyrics';

const STAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
/** `[ar:…]`, `[length:…]` — about the file, not lines of the text. */
const TAG = /^\[[a-z]+:[^\]]*\]$/i;

/** A text file beside a song: LRC, or plain lines. null — there is nothing in it. */
export function parseLyrics(file: string): Lyrics | null {
  const lines = file.replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter((line) => !TAG.test(line));
  const timed = lines.flatMap((line) => {
    const text = line.replaceAll(STAMP, '').trim();
    // A line that is sung several times has several stamps.
    return [...line.matchAll(STAMP)].map(([, minutes, seconds, fraction = '0']) => ({ startMs: Number(minutes) * 60_000 + Number(seconds) * 1000 + Math.round(Number(`0.${fraction}`) * 1000), text }));
  });
  if (timed.length > 0) return { synced: true, lines: timed.toSorted((a, b) => a.startMs - b.startMs) };
  const from = lines.findIndex((line) => line !== '');
  return from === -1 ? null : { synced: false, lines: lines.slice(from, lines.findLastIndex((line) => line !== '') + 1).map((text) => ({ startMs: null, text })) };
}
