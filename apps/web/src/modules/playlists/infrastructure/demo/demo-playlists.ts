import type { LibraryTrack, PlaylistLibraryPort, TrackId } from '../../../music';

interface DemoPlaylist {
  readonly id: string;
  title: string;
  trackIds: TrackId[];
}

/** The playlists the demo starts with, by the ids of the demo catalogue (modules/music/infrastructure/demo). */
const START: readonly { title: string; trackIds: readonly string[] }[] = [
  { title: 'Пізній вечір', trackIds: ['t3', 't1', 't7'] },
  { title: 'Для роботи', trackIds: ['t4', 't6', 't2'] },
];

/** Playlists in the memory of this tab: nothing is sent or saved, a reload brings the first ones back. */
export function createDemoPlaylists(tracks: (ids: readonly TrackId[]) => readonly LibraryTrack[]): PlaylistLibraryPort {
  let sequence = 0;
  const add = (title: string, trackIds: readonly string[]): DemoPlaylist => {
    sequence += 1;
    return { id: `demo-${sequence}`, title, trackIds: [...trackIds] as TrackId[] };
  };
  // Last changed first.
  let playlists = START.map(({ title, trackIds }) => add(title, trackIds));

  function change(id: string, edit: (playlist: DemoPlaylist) => void): void {
    const playlist = playlists.find((one) => one.id === id);
    if (!playlist) throw new Error('No such demo playlist');
    edit(playlist);
    playlists = [playlist, ...playlists.filter((one) => one !== playlist)];
  }

  return {
    list: async (containing) =>
      playlists.map(({ id, title, trackIds }) => ({
        id,
        title,
        trackCount: trackIds.length,
        coverUrl: tracks(trackIds.slice(0, 1))[0]?.track.coverUrl ?? null,
        contains: containing === null ? null : trackIds.includes(containing),
      })),
    open: async (id) => {
      const playlist = playlists.find((one) => one.id === id);
      return playlist ? { id, title: playlist.title, tracks: tracks(playlist.trackIds) } : null;
    },
    create: async (title) => {
      const playlist = add(title.trim(), []);
      playlists = [playlist, ...playlists];
      return { id: playlist.id, title: playlist.title, trackCount: 0, coverUrl: null, contains: null };
    },
    rename: async (id, title) => change(id, (playlist) => (playlist.title = title.trim())),
    remove: async (id) => void (playlists = playlists.filter((one) => one.id !== id)),
    setTrack: async (id, trackId, included) =>
      change(id, (playlist) => {
        const rest = playlist.trackIds.filter((one) => one !== trackId);
        if (!included) playlist.trackIds = rest;
        else if (rest.length === playlist.trackIds.length) playlist.trackIds.push(trackId);
      }),
    moveTrack: async (id, trackId, before) =>
      change(id, (playlist) => {
        const rest = playlist.trackIds.filter((one) => one !== trackId);
        const at = before === null ? rest.length : rest.indexOf(before);
        if (at !== -1) playlist.trackIds = rest.toSpliced(at, 0, trackId);
      }),
  };
}
