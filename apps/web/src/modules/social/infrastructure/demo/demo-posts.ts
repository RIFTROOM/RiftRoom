// Demonstration posts of the Feed (MVP.md §4: labelled as demo in the UI, nothing is fetched or
// sent). Raw data — the adapter validates it through the domain. Times are relative to "now" so the
// labels stay plausible; no real people. The music in them is the library's (demo-song.ts): a post about a track that is not
// there goes without it, a recommendation of nothing is left out.
import type { Post } from '../../domain/post';
import type { DemoSong } from './demo-song';

const HOUR = 3_600_000;

const named = ({ title, artist, coverUrl }: DemoSong) => ({ title, artist, ...(coverUrl !== undefined && { coverUrl }) });

export const demoPosts = (now: number, [first, second, third]: readonly DemoSong[]): readonly (Omit<Post, 'id'> & { readonly id: string })[] => [
  {
    id: 'p1',
    author: { name: 'Марія Шевчук', handle: '@maria.sh' },
    publishedAt: new Date(now - 0.6 * HOUR).toISOString(),
    text: 'Сьогодні в кімнаті о дев’ятій — збираємо нічний плейлист. Приходьте зі своїми треками.',
    origin: 'friend',
    likeCount: 12,
    commentCount: 3,
  },
  {
    id: 'p2',
    author: { name: 'Олексій Коваль', handle: '@oleksii' },
    publishedAt: new Date(now - 2 * HOUR).toISOString(),
    text: 'Слухаю третій день поспіль — і досі не набридло.',
    ...(first && { attachment: { kind: 'track', ...named(first), durationMs: first.durationMs } }),
    origin: 'friend',
    likeCount: 24,
    commentCount: 6,
  },
  {
    id: 'p6',
    author: { name: 'Нічні сесії', handle: '@night.sessions' },
    publishedAt: new Date(now - 1.2 * HOUR).toISOString(),
    text: 'Слухаємо разом від початку до кінця. Заходьте.',
    attachment: { kind: 'listening-session', roomName: 'Нічна кімната', hostName: 'Ірина', participants: 6, ...(second && { track: named(second) }) },
    origin: 'friend',
    likeCount: 9,
    commentCount: 4,
  },
  {
    id: 'p3',
    author: { name: 'Нічні сесії', handle: '@night.sessions' },
    publishedAt: new Date(now - 5 * HOUR).toISOString(),
    text: 'Кадр із вчорашньої сесії: тиша, вініл і дощ за вікном.',
    attachment: { kind: 'image', alt: 'Монохромна абстрактна ілюстрація: світла пляма на темному тлі', seed: 7 },
    origin: 'recommended',
    likeCount: 87,
    commentCount: 14,
  },
  ...(third
    ? [
        {
          id: 'p4',
          author: { name: 'RIFTROOM', handle: '@riftroom' },
          publishedAt: new Date(now - 26 * HOUR).toISOString(),
          text: 'Для гарного вечора.',
          attachment: { kind: 'recommendation', ...named(third), note: 'Схоже на те, що ви слухаєте останнім часом.' },
          origin: 'recommended',
          likeCount: 41,
          commentCount: 2,
        } satisfies Omit<Post, 'id'> & { readonly id: string },
      ]
    : []),
  {
    id: 'p5',
    author: { name: 'Данило Кравець', handle: '@danylo.k' },
    publishedAt: new Date(now - 30 * HOUR).toISOString(),
    text: 'Хто що порадить на вечір? Хочеться чогось теплого, але без вокалу.',
    origin: 'friend',
    likeCount: 5,
    commentCount: 9,
  },
];
