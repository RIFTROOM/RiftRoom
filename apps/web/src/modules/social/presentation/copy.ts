import type { FeedWidgetLabels } from '@riftroom/ui';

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
};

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

/** 381 000 ms → "6:21". */
export function durationLabel(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
