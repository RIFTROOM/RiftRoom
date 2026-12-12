import type { MusicPageLabels, MusicPlayerLabels } from '@riftroom/ui';
import type { PlaybackErrorCode } from '../../playback';

// Ukrainian interface copy of Music; the @riftroom/ui widgets receive every string via props.

export const musicLabels: MusicPageLabels = {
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
  unavailable: 'незабаром',
  page: 'Сторінка музики',
  queueEmpty: 'Черга порожня.',
  library: 'Бібліотека',
  liked: 'Вподобане',
  likedEmpty: 'Позначте трек сердечком — він з’явиться тут.',
  libraryNote: 'Плейлисти, альбоми й пошук музики — незабаром.',
};

/** Accessible name of the mobile mini player region. */
export const miniPlayerLabel = 'Міні-плеєр';

/** The real player and library (Stage 8). */
export const playerLabels: MusicPlayerLabels = {
  volume: 'Гучність',
  mute: 'Вимкнути звук',
  unmute: 'Увімкнути звук',
  search: 'Пошук треків',
  catalogue: 'Треки',
  loading: 'Завантаження…',
  more: 'Показати ще',
  retry: 'Спробувати ще раз',
  clearQueue: 'Очистити чергу',
  likeTrack: (title) => `Додати до вподобаного: ${title}`,
  queueTrack: (title) => `Додати в чергу: ${title}`,
  moveUp: (title) => `Вище в черзі: ${title}`,
  moveDown: (title) => `Нижче в черзі: ${title}`,
  removeFromQueue: (title) => `Прибрати з черги: ${title}`,
};

export const playerCopy = {
  locked: 'Увійдіть в акаунт, щоб шукати й слухати музику.',
  nothingPlayingHint: 'Оберіть трек у бібліотеці.',
  nothingFound: 'Нічого не знайдено.',
  emptyCatalogue: 'У бібліотеці ще немає треків.',
  listFailed: 'Не вдалося завантажити список.',
  likeFailed: 'Не вдалося зберегти «Вподобане». Спробуйте ще раз.',
  blocked: 'Браузер не дозволив почати звук. Натисніть «Відтворити».',
  found: (count: number, hasMore: boolean) => `Знайдено треків: ${count}${hasMore ? ' або більше' : ''}`,
} as const;

/** Every error leaves the track and its position in place: "play" tries again from there. */
export const playbackErrorCopy: Readonly<Record<PlaybackErrorCode, string>> = {
  'signed-out': 'Сесія завершилася. Увійдіть знову.',
  unavailable: 'Цей трек більше недоступний.',
  network: 'Немає зв’язку із сервером. Натисніть «Відтворити», щоб продовжити.',
  unsupported: 'Цей браузер не може відтворити трек.',
  decode: 'Файл треку пошкоджено.',
};
