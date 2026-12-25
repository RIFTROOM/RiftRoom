import type { DemoTrack } from '../../app/composition/adapters.demo';
import { demoCover } from './cover';

// Fixture tracks of the unit and integration tests: names and lengths, no recordings. The app itself names no music —
// it plays the songs of the local folder. `cover` — the three colours of a picture drawn by cover.ts.

export const DEMO_TRACKS = [
  { id: 't1', title: 'Midnight Echo', artists: ['Ambient Session'], genre: 'Ембієнт', durationMs: 381_000, cover: ['#0d1330', '#4b3f8f', '#d08a9b'] },
  { id: 't2', title: 'Northern Lights', artists: ['Glasshouse'], genre: 'Електроніка', durationMs: 245_000, cover: ['#04212b', '#1d7f78', '#b5e3a8'] },
  { id: 't3', title: 'Тиша над Дніпром', artists: ['Kyiv Nocturne'], genre: 'Неокласика', durationMs: 312_000, cover: ['#101a26', '#3f6a8a', '#e6c9a0'] },
  { id: 't4', title: 'Low Tide', artists: ['Mareva'], genre: 'Downtempo', durationMs: 228_000, cover: ['#0a2233', '#2f7ea3', '#cfe3df'] },
  { id: 't5', title: 'Скляне місто', artists: ['Glasshouse'], genre: 'Synthwave', durationMs: 254_000, cover: ['#1c0a2b', '#a0327e', '#f7a35e'] },
  { id: 't6', title: 'Paper Planets', artists: ['Orbit Club'], genre: 'Lo-Fi', durationMs: 176_000, cover: ['#2b1a12', '#a2643a', '#f0d8a8'] },
  { id: 't7', title: 'Ранковий туман', artists: ['Ambient Session', 'Mareva'], genre: 'Ембієнт', durationMs: 402_000, cover: ['#26302f', '#7d9490', '#e9ece4'] },
  { id: 't8', title: 'Night Bus Home', artists: ['Orbit Club'], genre: 'Breakbeat', durationMs: 219_000, cover: ['#0b0d12', '#2c3f63', '#d9553f'] },
] as const;

/** What the demo listener has already marked and heard. */
export const DEMO_LIKED = ['t3', 't5'] as const;
export const DEMO_RECENT = ['t1', 't6', 't2'] as const;

/** Where the player was left: the first four tracks, "Midnight Echo" (6:21) paused at 2:48. */
export const DEMO_START = { trackIds: ['t1', 't2', 't3', 't4'], positionMs: 168_000 } as const;

/** Texts written for the demo; times in seconds. */
export const DEMO_LYRICS: Readonly<Record<string, readonly (readonly [number, string])[]>> = {
  t1: [
    [12, 'Місто гасить вікна одне за одним'],
    [34, 'Луна від кроків ще пам’ятає день'],
    [58, 'Опівночі все звучить повільніше'],
    [84, 'Навіть годинник тримає подих'],
    [112, ''],
    [126, 'Я залишу світло в коридорі'],
    [151, 'Щоб твоя луна знайшла дорогу'],
    [172, 'Опівночі ми чуємо краще'],
    [198, 'Те, що вдень губиться в словах'],
    [228, ''],
    [246, 'Місто дихає рівно й глибоко'],
    [275, 'І луна відповідає: тут'],
    [310, 'Тут'],
  ],
  t3: [
    [10, 'Над водою стоїть тепла тиша'],
    [36, 'Міст тримає два береги'],
    [64, 'Вогні пливуть за течією'],
    [92, 'І не поспішають додому'],
    [130, 'Дніпро говорить пошепки'],
    [168, 'А ми слухаємо до ранку'],
  ],
};

const stamp = (seconds: number) => `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}.00]`;

/** The fixtures as the demo library loads them; `demo:<ms>` is what the silent driver "plays". */
export const demoTracks = (): readonly DemoTrack[] =>
  DEMO_TRACKS.map(({ cover, ...track }, index) => ({
    ...track,
    coverUrl: demoCover(cover, index + 1),
    audioUrl: `demo:${track.durationMs}`,
    mimeType: 'audio/x-demo',
    lyrics: DEMO_LYRICS[track.id]?.map(([seconds, text]) => `${stamp(seconds)}${text}`).join('\n') ?? null,
  }));
