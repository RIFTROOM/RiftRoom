// Storybook-only mock data that both the Workspace and the Music page show.
import { House, MessageCircle, Music, Search, Bookmark, Users, type MusicTrackItem, type MusicWidgetLabels, type NavigationItem } from '@riftroom/ui';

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
  like: 'Додати до улюблених',
  shuffle: 'Перемішати',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  upNext: 'Далі в черзі',
};

export const tracks: MusicTrackItem[] = [
  { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' },
  { id: 't2', title: 'Northern Lights', artist: 'Glasshouse', durationLabel: '4:05' },
  { id: 't3', title: 'Тиша над Дніпром', artist: 'Kyiv Nocturne', durationLabel: '5:12' },
  { id: 't4', title: 'Low Tide', artist: 'Mareva', durationLabel: '3:48' },
  { id: 't5', title: 'Ґрафітові хмари', artist: 'Півн. Вітер', durationLabel: '4:33' },
];

export const navItems: NavigationItem[] = [
  { id: 'home', label: 'Головна', icon: House },
  { id: 'search', label: 'Пошук', note: 'незабаром', icon: Search, disabled: true },
  { id: 'music', label: 'Музика', icon: Music },
  { id: 'chat', label: 'Чат', icon: MessageCircle, indicator: true, indicatorLabel: 'є непрочитані повідомлення' },
  // Storybook preview only: these sections do not exist yet, so they are rendered disabled.
  { id: 'friends', label: 'Друзі', note: 'незабаром', icon: Users, disabled: true },
  { id: 'saved', label: 'Збережене', note: 'незабаром', icon: Bookmark, disabled: true },
];
