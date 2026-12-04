// Demonstration content of the Chat (MVP.md §4: labelled as demo in the UI, stays in this browser,
// nothing is sent anywhere). Raw data — the adapter validates it through the domain.

export const DEMO_CONVERSATIONS = [
  { id: 'c1', title: 'Олексій Коваль', preview: 'Слухаєш цей альбом? Друга сторона просто космос', lastActivityLabel: '14:27', unreadCount: 2 },
  { id: 'c2', title: 'Марія Шевчук', preview: 'Можемо ввечері зібратися в кімнаті', lastActivityLabel: '12:03' },
  { id: 'c3', title: 'Данило Кравець', preview: 'Класний трек, дякую!', lastActivityLabel: 'Вчора' },
  { id: 'c4', title: 'Нічні сесії', preview: 'Ірина: додала три треки в чергу', lastActivityLabel: 'Вчора', unreadCount: 5 },
] as const;

export const DEMO_MESSAGES: Readonly<Record<string, readonly { id: string; authorName: string; own?: boolean; text: string; sentAtLabel: string }[]>> = {
  c1: [
    { id: 'm1', authorName: 'Олексій Коваль', text: 'Привіт! Слухаєш цей альбом?', sentAtLabel: '14:21' },
    { id: 'm2', authorName: 'Ви', own: true, text: 'Так, другий раз поспіль. Midnight Echo — найкращий трек.', sentAtLabel: '14:23' },
    { id: 'm3', authorName: 'Олексій Коваль', text: 'Друга сторона просто космос. Зберемося ввечері в кімнаті?', sentAtLabel: '14:26' },
    { id: 'm3a', authorName: 'Ви', own: true, text: 'Так, о дев’ятій. Візьми свою чергу.', sentAtLabel: '14:27' },
    { id: 'm3b', authorName: 'Олексій Коваль', text: 'Маю кілька треків від Glasshouse, Northern Lights точно додам.', sentAtLabel: '14:29' },
    { id: 'm3c', authorName: 'Ви', own: true, text: 'Чудово. І щось спокійне на початок, щоб розігнатися.', sentAtLabel: '14:30' },
    { id: 'm3d', authorName: 'Олексій Коваль', text: 'Тоді Low Tide від Mareva — ідеально для старту.', sentAtLabel: '14:31' },
    { id: 'm3e', authorName: 'Ви', own: true, text: 'Беру. А закриємо «Тиша над Дніпром».', sentAtLabel: '14:33' },
    { id: 'm3f', authorName: 'Олексій Коваль', text: 'Домовились. Покличу ще Марію й Данила.', sentAtLabel: '14:35' },
    { id: 'm3g', authorName: 'Ви', own: true, text: 'До зустрічі в кімнаті!', sentAtLabel: '14:36' },
  ],
  c2: [{ id: 'm4', authorName: 'Марія Шевчук', text: 'Можемо ввечері зібратися в кімнаті', sentAtLabel: '12:03' }],
  c3: [{ id: 'm5', authorName: 'Данило Кравець', text: 'Класний трек, дякую!', sentAtLabel: 'Вчора' }],
  c4: [{ id: 'm6', authorName: 'Ірина', text: 'Додала три треки в чергу', sentAtLabel: 'Вчора' }],
};
