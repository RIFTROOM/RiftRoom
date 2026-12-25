/** One line of a text; `startMs` — when it is sung, null in a text without times. */
export interface LyricsLine {
  readonly startMs: number | null;
  readonly text: string;
}

export interface Lyrics {
  /** Every line has its time. */
  readonly synced: boolean;
  readonly lines: readonly LyricsLine[];
}

/** The line that is sung at the position: the last one that has begun; −1 — before the first one, or without times. */
export function lineAt({ synced, lines }: Lyrics, positionMs: number): number {
  return synced ? lines.findLastIndex(({ startMs }) => startMs !== null && startMs <= positionMs) : -1;
}
