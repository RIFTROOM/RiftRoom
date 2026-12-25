import { describe, expect, it } from 'vitest';
import type { PlaylistLibraryPort, TrackId } from '../../music';

/** Contract of PlaylistLibraryPort — every adapter runs this same suite (rule F9d). `tracks` — three tracks the adapter knows. */
export function describePlaylistLibraryContract(name: string, create: () => { port: PlaylistLibraryPort; tracks: readonly [TrackId, TrackId, TrackId] }) {
  describe(`PlaylistLibraryPort contract — ${name}`, () => {
    it('a playlist is created, renamed, filled, put in order and removed', async () => {
      const { port, tracks } = create();
      const [a, b, c] = tracks;
      const { id, title } = await port.create('Ранок');
      expect(title).toBe('Ранок');
      expect((await port.list(null))[0]).toMatchObject({ id, title: 'Ранок', trackCount: 0, contains: null });
      for (const track of [a, b, c, a]) await port.setTrack(id, track, true);
      const order = async () => (await port.open(id))!.tracks.map(({ track }) => track.id);
      expect(await order()).toEqual([a, b, c]);
      await port.moveTrack(id, c, a);
      expect(await order()).toEqual([c, a, b]);
      await port.moveTrack(id, c, null);
      expect(await order()).toEqual([a, b, c]);
      await port.setTrack(id, b, false);
      await port.rename(id, 'Вечір');
      expect(await port.open(id)).toMatchObject({ id, title: 'Вечір', tracks: [{ track: { id: a } }, { track: { id: c } }] });
      const mark = async (track: TrackId) => (await port.list(track)).find((one) => one.id === id)?.contains;
      expect([await mark(a), await mark(b)]).toEqual([true, false]);
      await port.remove(id);
      expect(await port.open(id)).toBeNull();
      expect((await port.list(null)).some((one) => one.id === id)).toBe(false);
    });
  });
}
