import type { FeedWidgetLabels, FriendsActivityLabels, PostComposerLabels } from '@riftroom/ui';

// Ukrainian interface copy of the Feed; the @riftroom/ui widget receives every string via props.

export const feedLabels: FeedWidgetLabels = {
  title: 'Головна',
  subtitle: 'Музика, друзі й усе, що відбувається навколо.',
  posts: 'Стрічка',
  loading: 'Завантаження стрічки…',
  error: 'Не вдалося завантажити стрічку.',
  retry: 'Спробувати ще раз',
  empty: 'Тут поки порожньо.',
  track: 'Трек',
  recommendation: 'Рекомендація',
  like: (count) => `Подобається: ${count}`,
  comments: (count) => `Коментарі: ${count}`,
  share: 'Поділитися',
  unavailable: 'незабаром',
  local: 'лише на цьому пристрої',
  listen: (title) => `Слухати «${title}»`,
  listeningSession: 'Кімната прослуховування',
  host: (name) => `Веде ${name}`,
  openRoom: 'Переглянути кімнату',
  menu: {
    open: (author) => `Дії з постом: ${author}`,
    hide: 'Сховати пост',
    delete: 'Видалити пост',
    copyLink: 'Копіювати посилання',
    report: 'Поскаржитися',
  },
  hiddenNotice: 'Пост приховано',
  undoHide: 'Повернути',
  announcements: { hidden: 'Пост приховано', restored: 'Пост повернуто', deleted: 'Пост видалено' },
};

export const composerLabels: PostComposerLabels = {
  region: 'Нова публікація',
  placeholder: 'Що у вас нового?',
  attachTrack: 'Додати поточний трек',
  attachTrackUnavailable: 'Немає поточного треку',
  attachImage: 'Додати демо-зображення',
  removeAttachment: 'Прибрати вкладення',
  publish: 'Опублікувати',
  cancel: 'Скасувати',
  scope: 'Публікується лише на цьому пристрої, до перезавантаження',
  errors: { 'empty-post': 'Напишіть щось або додайте вкладення.', 'too-long': 'Задовгий текст.' },
  remaining: (count) => `Залишилось символів: ${count}`,
  published: 'Пост додано на цьому пристрої',
};

export const friendsLabels: FriendsActivityLabels = {
  title: 'Друзі зараз',
  note: 'Демо-статуси, не в реальному часі',
  presence: { online: 'у мережі', away: 'на паузі', offline: 'не в мережі' },
  inRoom: 'У кімнаті прослуховування',
  loading: 'Завантаження…',
  error: 'Не вдалося завантажити активність друзів.',
  empty: 'Поки нікого.',
};

const plural = new Intl.PluralRules('uk');
const PARTICIPANTS: Partial<Record<Intl.LDMLPluralRule, string>> = { one: 'учасник', few: 'учасники', many: 'учасників', other: 'учасника' };

/** 1 → "1 учасник", 3 → "3 учасники", 6 → "6 учасників". */
export function participantsLabel(count: number): string {
  return `${count} ${PARTICIPANTS[plural.select(count)] ?? 'учасників'}`;
}

const relative = new Intl.RelativeTimeFormat('uk', { numeric: 'auto' });

/** "щойно", "40 хвилин тому", "2 години тому", "вчора", "3 дні тому". */
export function publishedLabel(iso: string, now: number): string {
  const minutes = Math.round((Date.parse(iso) - now) / 60_000);
  if (minutes > -1) return 'щойно';
  if (minutes > -60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

/** 381 000 ms → "6:21"; unknown → "". */
export function durationLabel(ms: number | null): string {
  if (ms === null) return '';
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
