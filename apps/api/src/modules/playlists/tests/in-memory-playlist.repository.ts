import type { PlaylistPlace, PlaylistRepository } from '../application/ports/playlist-repository.port.js';

interface Row {
  id: string;
  ownerId: string;
  title: string;
  updatedAt: number;
  places: PlaylistPlace[];
}

/** PlaylistRepository in memory — for unit tests only. */
export function createInMemoryPlaylistRepository(): PlaylistRepository {
  const rows = new Map<string, Row>();
  const own = (ownerId: string, id: string) => {
    const row = rows.get(id);
    return row?.ownerId === ownerId ? row : undefined;
  };
  const sorted = ({ places }: Row) => places.toSorted((a, b) => (a.position < b.position ? -1 : 1));
  return {
    list: async (ownerId) =>
      [...rows.values()]
        .filter((row) => row.ownerId === ownerId)
        .toSorted((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1))
        .map((row) => ({ id: row.id, title: row.title, trackCount: row.places.length, firstTrackId: sorted(row)[0]?.trackId ?? null })),
    containing: async (ownerId, trackId) => new Set([...rows.values()].filter((row) => row.ownerId === ownerId && row.places.some((place) => place.trackId === trackId)).map(({ id }) => id)),
    create: async (ownerId, { id, title }, at) => void rows.set(id, { id, ownerId, title, updatedAt: at.getTime(), places: [] }),
    find: async (ownerId, id) => {
      const row = own(ownerId, id);
      return row ? { id: row.id, title: row.title } : null;
    },
    places: async (id) => sorted(rows.get(id)!),
    lock: async (ownerId, id, at) => {
      const row = own(ownerId, id);
      if (row) row.updatedAt = at.getTime();
      return row !== undefined;
    },
    lockOwner: async () => undefined,
    rename: async (id, title) => void (rows.get(id)!.title = title),
    place: async (id, place) => {
      const row = rows.get(id)!;
      row.places = [...row.places.filter(({ trackId }) => trackId !== place.trackId), place];
    },
    removeTrack: async (id, trackId) => {
      const row = rows.get(id)!;
      row.places = row.places.filter((place) => place.trackId !== trackId);
    },
    remove: async (ownerId, id) => own(ownerId, id) !== undefined && rows.delete(id),
  };
}
