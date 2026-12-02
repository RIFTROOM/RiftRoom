import type { MusicWidgetLabels } from '@riftroom/ui';

// Ukrainian interface copy of Music; the @riftroom/ui widgets receive every string via props.

export const musicLabels: MusicWidgetLabels = {
  title: 'Музика',
  expand: 'Відкрити музику',
  // D-15 app shell: collapsing puts Music back into the context panel (Now Playing).
  collapse: 'Згорнути музику',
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

/** Accessible name of the mobile mini player region. */
export const miniPlayerLabel = 'Міні-плеєр';
