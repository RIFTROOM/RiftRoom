import type { MusicWidgetLabels } from '@riftroom/ui';

// Ukrainian interface copy of the app-level Music surface (the Chat copy lives in its module). The UI
// components receive every string via props; localisation is a later decision.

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
