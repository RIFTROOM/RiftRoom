// Demonstration posts of the Feed (MVP.md §4: labelled as demo in the UI, nothing is fetched or
// sent). Raw data — the adapter validates it through the domain. Times are relative to "now" so the
// labels stay plausible; no real people.

const HOUR = 3_600_000;

export const demoPosts = (now: number) =>
  [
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
      text: 'Друга сторона цього альбому — просто космос.',
      attachment: { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationMs: 381_000 },
      origin: 'friend',
      likeCount: 24,
      commentCount: 6,
    },
    {
      id: 'p6',
      author: { name: 'Нічні сесії', handle: '@night.sessions' },
      publishedAt: new Date(now - 1.2 * HOUR).toISOString(),
      text: 'Слухаємо новий альбом від початку до кінця. Заходьте.',
      attachment: { kind: 'listening-session', roomName: 'Нічна кімната', hostName: 'Ірина', participants: 6, track: { title: 'Northern Lights', artist: 'Glasshouse' } },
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
    {
      id: 'p4',
      author: { name: 'RIFTROOM', handle: '@riftroom' },
      publishedAt: new Date(now - 26 * HOUR).toISOString(),
      text: 'Для повільного вечора.',
      attachment: { kind: 'recommendation', title: 'Low Tide', artist: 'Mareva', note: 'Схоже на те, що ви слухаєте останнім часом.' },
      origin: 'recommended',
      likeCount: 41,
      commentCount: 2,
    },
    {
      id: 'p5',
      author: { name: 'Данило Кравець', handle: '@danylo.k' },
      publishedAt: new Date(now - 30 * HOUR).toISOString(),
      text: 'Хтось знає схожі на Glasshouse? Хочеться чогось теплого, але без вокалу.',
      origin: 'friend',
      likeCount: 5,
      commentCount: 9,
    },
  ] as const;
