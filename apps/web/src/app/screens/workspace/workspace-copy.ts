import type { ChatWidgetLabels, MusicWidgetLabels } from '@riftroom/ui';

// Ukrainian interface copy for the Workspace shell. The UI components receive every string via
// props; localisation (and moving the copy into modules) is a later decision.

export const chatLabels: ChatWidgetLabels = {
  title: 'Чат',
  expand: 'Відкрити чат у головній області',
  collapse: 'Повернути чат на бічну панель',
  searchPlaceholder: 'Пошук розмов',
  conversations: 'Розмови',
  noConversations: 'Розмов ще немає. Напишіть другові — розмова з’явиться тут.',
  selectConversation: 'Оберіть розмову ліворуч',
  noMessages: 'Повідомлень ще немає. Почніть розмову першим.',
  messages: 'Повідомлення',
  composer: 'Повідомлення',
  composerPlaceholder: 'Напишіть повідомлення…',
  send: 'Надіслати',
  unread: (count) => `${count} непрочитан${count === 1 ? 'е' : 'их'}`,
};

export const musicLabels: MusicWidgetLabels = {
  title: 'Музика',
  expand: 'Відкрити музику в головній області',
  collapse: 'Повернути музику на бічну панель',
  nowPlaying: 'Зараз грає',
  nothingPlaying: 'Нічого не грає',
  nothingPlayingHint: 'Оберіть трек у бібліотеці або приєднайтеся до кімнати.',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до вподобаного',
  shuffle: 'Перемішати',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  upNext: 'Далі в черзі',
};
