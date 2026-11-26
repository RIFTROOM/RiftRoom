import type { MusicTrackItem } from '@riftroom/ui';

/**
 * Demonstration content of the Music widget (Stage 4 PR A). In memory only, nothing is sent
 * anywhere; the UI labels it as demo data (MVP.md §4). Replaced by the Music module with its own
 * ports and demo adapter (`modules/music/infrastructure/demo`, rule F9). The Chat demo data moved to
 * `modules/chat/infrastructure/demo` in Stage 4 PR D1.
 */
export interface WorkspacePreview {
  readonly nowPlaying: {
    readonly track: MusicTrackItem;
    readonly queue: readonly MusicTrackItem[];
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
    nowPlaying: { track, queue },
  };
}

