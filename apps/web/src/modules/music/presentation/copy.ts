import type { EqualizerLabels, MusicWidgetLabels, PlayerLabels, TrackListLabels } from '@riftroom/ui';
import type { PlaybackErrorCode, SoundEffect, SoundPreset } from '../../playback';
import type { MusicNote } from '../application/state/music-store';
import type { MusicView } from './views';

// Ukrainian interface copy of Music; the @riftroom/ui widgets receive every string via props.

/** The names of one control are the same on every view of the player. */
const player = {
  nothingPlaying: 'Нічого не грає',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до улюблених',
  shuffle: 'Випадковий порядок',
  repeat: 'Повтор треку',
  position: 'Позиція відтворення',
  positionValue: (position: string, duration: string) => `${position} з ${duration}`,
};

/** The small views outside the page: Now Playing and the mini player. */
export const musicLabels: MusicWidgetLabels = {
  ...player,
  title: 'Музика',
  expand: 'Відкрити музику',
  collapse: 'Згорнути музику',
  nowPlaying: 'Зараз грає',
  nothingPlayingHint: 'Оберіть трек у медіатеці.',
  upNext: 'Далі в черзі',
};

/** Accessible name of the mobile mini player region. */
export const miniPlayerLabel = 'Міні-плеєр';

export const playerLabels: PlayerLabels = {
  ...player,
  player: 'Плеєр',
  volume: 'Гучність',
  mute: 'Вимкнути звук',
  unmute: 'Увімкнути звук',
  lyrics: 'Текст треку',
  queue: 'Черга',
  sound: 'Звучання',
  expand: 'Зараз грає',
};

export const listLabels: TrackListLabels = {
  play: player.play,
  pause: player.pause,
  likeTrack: (title) => `Додати до улюблених: ${title}`,
  trackActions: (title) => `Дії з треком: ${title}`,
  moveUp: (title) => `Вище в черзі: ${title}`,
  moveDown: (title) => `Нижче в черзі: ${title}`,
  removeFromQueue: (title) => `Прибрати з черги: ${title}`,
};

export const viewTitles: Readonly<Record<Exclude<MusicView['name'], 'playlist'>, string>> = {
  home: 'Головна',
  library: 'Медіатека',
  liked: 'Улюблені',
  recent: 'Нещодавні',
  search: 'Результати пошуку',
  queue: 'Черга',
  sound: 'Звучання',
  now: 'Зараз грає',
  lyrics: 'Текст треку',
};

export const pageCopy = {
  title: musicLabels.title,
  collapse: musicLabels.collapse,
  sections: 'Розділи музики',
  brand: 'RiftRoom',
  search: 'Пошук треків',
  searchPlaceholder: 'Пошук треків і виконавців',
  more: 'Ще',
  close: 'Закрити',
  locked: 'Увійдіть в акаунт, щоб шукати й слухати музику.',

  pick: 'Вибір RiftRoom',
  listen: 'Слухати',
  forYou: 'Для тебе',
  allTracks: 'Усі треки',
  recentlyPlayed: 'Нещодавно прослухані',
  daily: 'Добірка дня',

  tracks: 'Треки',
  playAll: 'Усе',
  playAllLabel: 'Відтворити усе',
  clearQueue: 'Очистити далі',
  loading: 'Завантаження…',
  loadMore: 'Показати ще',
  retry: 'Спробувати ще раз',
  listFailed: 'Не вдалося завантажити список.',
  emptyCatalogue: 'У медіатеці ще немає треків.',
  empty: 'Тут поки немає треків',
  likedEmpty: 'Позначте трек сердечком — він з’явиться тут.',
  queueEmpty: 'Черга порожня. Оберіть трек у медіатеці.',
  nothingFound: 'Нічого не знайдено.',
  searchHint: 'Почніть вводити назву або виконавця.',
  found: (count: number, hasMore: boolean) => `Знайдено треків: ${count}${hasMore ? ' або більше' : ''}`,

  lyricsNone: 'У цього треку немає тексту.',
  lyricsFailed: 'Не вдалося завантажити текст.',
  lyricsSynced: 'Синхронний текст',
  lyricsPlain: 'Текст без часових міток',
  text: 'Текст',
  cover: 'Обкладинка',
} as const;

export const playlistCopy = {
  title: 'Плейлисти',
  create: 'Створити плейлист',
  chip: 'Плейлист',
  new: 'Новий плейлист',
  name: 'Назва плейлиста',
  submit: 'Створити',
  rename: 'Перейменувати',
  save: 'Зберегти',
  remove: 'Видалити плейлист',
  removeQuestion: (title: string) => `«${title}» зникне з ваших плейлистів. Самі треки залишаться в медіатеці.`,
  removeConfirm: 'Видалити',
  cancel: 'Скасувати',
  pickTracks: 'Обрати треки',
  missing: 'Такого плейлиста немає.',
  failed: 'Плейлисти не завантажилися.',
  none: 'Ще немає жодного плейлиста.',
  moveUp: 'Вище в плейлисті',
  moveDown: 'Нижче в плейлисті',
} as const;

export const trackCopy = {
  next: 'Слухати наступним',
  last: 'Додати в кінець черги',
} as const;

export const equalizerLabels: EqualizerLabels = {
  title: 'Еквалайзер',
  processing: 'Обробка звуку',
  preset: 'Профіль',
  customPreset: 'Власний',
  reset: 'Скинути еквалайзер',
  spectrum: 'Спектр частот',
  processingOff: 'Обробку вимкнено',
  compensation: (db) => `Автопідсилення ${decibels(db)} дБ`,
  level: (db) => `${db > 0 ? '+' : ''}${decibels(db)} дБ`,
};

const decibels = (db: number) => String(db).replace('-', '−').replace('.', ',');

export const soundCopy = {
  effects: 'Ефекти',
  amount: 'Сила ефекту',
  band: (hz: number) => `${hz} Гц`,
  unsupported: 'Тут звук не обробляється: налаштування збережуться, але почути їх не вийде.',
} as const;

export const presetNames: Readonly<Record<SoundPreset, string>> = {
  flat: 'Рівний',
  'deep-bass': 'Глибокий бас',
  vocal: 'Вокал',
  electronic: 'Електроніка',
  acoustic: 'Акустика',
};

export const effectNames: Readonly<Record<SoundEffect, string>> = {
  none: 'Без ефекту',
  underwater: 'Underwater',
  'underwater-wave': 'Underwater Wave',
  'lo-fi': 'Lo-Fi',
  telephone: 'Телефон',
  echo: 'Ехо',
  chorus: 'Хорус',
  reverb: 'Реверберація',
};

export const playerCopy = {
  blocked: 'Браузер не дозволив почати звук. Натисніть «Відтворити».',
} as const;

/** Every error leaves the track and its position in place: "play" tries again from there. */
export const playbackErrorCopy: Readonly<Record<PlaybackErrorCode, string>> = {
  'signed-out': 'Сесія завершилася. Увійдіть знову.',
  unavailable: 'Цей трек більше недоступний.',
  network: 'Немає зв’язку із сервером. Натисніть «Відтворити», щоб продовжити.',
  unsupported: 'Цей браузер не може відтворити трек.',
  decode: 'Файл треку пошкоджено.',
};

export const noteCopy: Readonly<Record<MusicNote, string>> = {
  queued: 'Додано в кінець черги',
  'queued-next': 'Трек звучатиме наступним',
  'shuffle-on': 'Випадковий порядок',
  'shuffle-off': 'За чергою',
  'repeat-on': 'Повтор треку ввімкнено',
  'repeat-off': 'Повтор вимкнено',
  'like-failed': 'Не вдалося зберегти «Улюблені». Спробуйте ще раз.',
  'playlist-created': 'Плейлист створено',
  'playlist-removed': 'Плейлист видалено',
  'playlist-track-added': 'Додано до плейлиста',
  'playlist-track-removed': 'Вилучено з плейлиста',
  'playlist-limit': 'Більше сюди не вміститься.',
  'playlist-failed': 'Не вдалося змінити плейлист. Спробуйте ще раз.',
};
