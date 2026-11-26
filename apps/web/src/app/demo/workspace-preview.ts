import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ChatConversationItem, ChatMessageItem, MusicTrackItem } from '@riftroom/ui';

/** Interface-only player state of the demo (no audio). Outside React, so moving the widget keeps it. */
export interface DemoPlayerState {
  readonly isPlaying: boolean;
  readonly liked: boolean;
}

/**
 * Demonstration content for the Dock widgets (Stage 4 PR A). In memory only, nothing is sent
 * anywhere; the UI labels it as demo data (MVP.md §4). Replaced by the Chat and Music modules with
 * their own ports and demo adapters (`modules/<name>/infrastructure/demo`, rule F9) in Stage 4.3.
 */
export interface WorkspacePreview {
  readonly conversations: readonly ChatConversationItem[];
  /** Messages of the demo conversations, by conversation id. */
  readonly messages: Readonly<Record<string, readonly ChatMessageItem[]>>;
  readonly player: StoreApi<DemoPlayerState>;
  readonly nowPlaying: {
    readonly track: MusicTrackItem;
    readonly queue: readonly MusicTrackItem[];
    /** 0–100. */
    readonly progress: number;
    readonly positionLabel: string;
  };
}

const tracks: MusicTrackItem[] = [
  { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' },
  { id: 't2', title: 'Northern Lights', artist: 'Glasshouse', durationLabel: '4:05' },
  { id: 't3', title: 'Тиша над Дніпром', artist: 'Kyiv Nocturne', durationLabel: '5:12' },
  { id: 't4', title: 'Low Tide', artist: 'Mareva', durationLabel: '3:48' },
];

export function createWorkspacePreview(): WorkspacePreview {
  const [track, ...queue] = tracks as [MusicTrackItem, ...MusicTrackItem[]];
  return {
    conversations: [
      { id: 'c1', title: 'Олексій Коваль', initials: 'ОК', preview: 'Слухаєш цей альбом? Друга сторона просто космос', timeLabel: '14:27', unreadCount: 2 },
      { id: 'c2', title: 'Марія Шевчук', initials: 'МШ', preview: 'Можемо ввечері зібратися в кімнаті', timeLabel: '12:03' },
      { id: 'c3', title: 'Данило Кравець', initials: 'ДК', preview: 'Класний трек, дякую!', timeLabel: 'Вчора' },
      { id: 'c4', title: 'Нічні сесії', initials: 'НС', preview: 'Ірина: додала три треки в чергу', timeLabel: 'Вчора', unreadCount: 5 },
    ] satisfies ChatConversationItem[],
    messages: {
      c1: [
        { id: 'm1', author: 'Олексій Коваль', initials: 'ОК', text: 'Привіт! Слухаєш цей альбом?', timeLabel: '14:21' },
        { id: 'm2', author: 'Ви', initials: 'Ви', text: 'Так, другий раз поспіль. Midnight Echo — найкращий трек.', timeLabel: '14:23', own: true },
        { id: 'm3', author: 'Олексій Коваль', initials: 'ОК', text: 'Друга сторона просто космос. Зберемося ввечері в кімнаті?', timeLabel: '14:26' },
      ],
      c2: [{ id: 'm4', author: 'Марія Шевчук', initials: 'МШ', text: 'Можемо ввечері зібратися в кімнаті', timeLabel: '12:03' }],
      c3: [{ id: 'm5', author: 'Данило Кравець', initials: 'ДК', text: 'Класний трек, дякую!', timeLabel: 'Вчора' }],
      c4: [{ id: 'm6', author: 'Ірина', initials: 'І', text: 'Додала три треки в чергу', timeLabel: 'Вчора' }],
    },
    player: createStore<DemoPlayerState>(() => ({ isPlaying: false, liked: false })),
    nowPlaying: { track, queue, progress: 44, positionLabel: '2:48' },
  };
}

