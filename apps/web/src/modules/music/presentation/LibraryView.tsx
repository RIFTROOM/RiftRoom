import { useCallback, useMemo } from 'react';
import { MusicIconButton, MusicPill, musicPill, MusicViewHeader, MusicViewLink, Pencil, Play, QueueList, TrackList, TrackListStatus, Trash2 } from '@riftroom/ui';
import type { ShelfName, TrackList as Shelf } from '../application/state/music-store';
import { currentItem, upNext } from '../domain/queue';
import type { Track } from '../domain/track';
import { useMusicModule } from './context';
import { listLabels, pageCopy, playlistCopy, viewTitles } from './copy';
import { asTrackId, useCurrentTrack, useIsPlaying, useMusic } from './hooks';
import { toQueueRow, toRow } from './items';
import { useMusicPage } from './page-context';
import type { MusicView } from './views';

type ListView = Exclude<MusicView, { name: 'home' | 'sound' | 'now' | 'lyrics' }>;

function PlayAll({ onPress }: { onPress: () => void }) {
  return (
    <MusicPill variant="primary" aria-label={pageCopy.playAllLabel} onClick={onPress}>
      <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />
      {pageCopy.playAll}
    </MusicPill>
  );
}

function Tracks({ tracks }: { tracks: readonly Track[] }) {
  const { useCases } = useMusicModule();
  const { openTrack } = useMusicPage();
  const liked = useMusic((state) => state.liked);
  const current = useCurrentTrack();
  const rows = useMemo(() => tracks.map((track) => toRow(track, liked)), [tracks, liked]);
  const play = useCallback((id: string) => useCases.playList(tracks.map((track) => track.id), asTrackId(id)), [useCases, tracks]);
  const like = useCallback((id: string) => useCases.toggleLike(asTrackId(id)), [useCases]);
  return rows.length === 0 ? null : <TrackList label={pageCopy.tracks} tracks={rows} current={current} labels={listLabels} onPlay={play} onLike={like} onMore={openTrack} />;
}

/** One shelf of the library, page by page. */
function ShelfTracks({ name, shelf, empty }: { name: ShelfName; shelf: Shelf; empty: string }) {
  const { useCases } = useMusicModule();
  const more = () => useCases.loadMore(name);
  const waiting = shelf.status === 'loading';
  return (
    <div aria-busy={waiting}>
      <Tracks tracks={shelf.tracks} />
      {shelf.status === 'error' ? (
        <TrackListStatus action={{ label: pageCopy.retry, onPress: more }}>
          <p role="alert">{pageCopy.listFailed}</p>
        </TrackListStatus>
      ) : shelf.tracks.length === 0 ? (
        <TrackListStatus>
          <p>{waiting ? pageCopy.loading : empty}</p>
        </TrackListStatus>
      ) : (
        shelf.hasMore && <TrackListStatus action={{ label: pageCopy.loadMore, onPress: more, disabled: waiting }} />
      )}
    </div>
  );
}

const SHELF_OF = { library: 'catalogue', liked: 'liked', recent: 'recent', search: 'results' } as const satisfies Record<string, ShelfName>;

function ShelfView({ view }: { view: keyof typeof SHELF_OF }) {
  const { useCases } = useMusicModule();
  const { links, createPlaylist } = useMusicPage();
  const name = SHELF_OF[view];
  const shelf = useMusic((state) => state.shelves[name]);
  const query = useMusic((state) => state.query.trim());
  const empty = {
    library: pageCopy.emptyCatalogue,
    liked: pageCopy.likedEmpty,
    recent: pageCopy.empty,
    search: query === '' ? pageCopy.searchHint : pageCopy.nothingFound,
  }[view];
  return (
    <>
      <MusicViewHeader title={viewTitles[view]} actions={shelf.tracks.length > 0 && <PlayAll onPress={() => useCases.playAll(shelf.tracks.map(({ id }) => id))} />} />
      {view === 'library' && (
        <div className="mb-5 flex flex-wrap gap-2.5 @max-music-phone/music:gap-[7px]">
          {(['liked', 'recent'] as const).map((other) => (
            <MusicViewLink key={other} view={other} links={links} className={musicPill()}>
              {viewTitles[other]}
            </MusicViewLink>
          ))}
          <MusicPill aria-label={playlistCopy.create} onClick={createPlaylist}>
            <span aria-hidden="true">+</span> {playlistCopy.chip}
          </MusicPill>
        </div>
      )}
      {view === 'search' && <output className="sr-only">{query !== '' && shelf.status === 'ready' ? pageCopy.found(shelf.tracks.length, shelf.hasMore) : ''}</output>}
      <ShelfTracks name={name} shelf={shelf} empty={empty} />
    </>
  );
}

function QueueView() {
  const { useCases } = useMusicModule();
  const queue = useMusic((state) => state.queue);
  const liked = useMusic((state) => state.liked);
  const isPlaying = useIsPlaying();
  const rows = useMemo(() => queue.items.map((item) => toQueueRow(item, liked)), [queue, liked]);
  const entry = currentItem(queue);
  const like = useCallback((id: string) => useCases.toggleLike(asTrackId(id)), [useCases]);
  return (
    <>
      <MusicViewHeader title={viewTitles.queue} actions={upNext(queue).length > 0 && <MusicPill onClick={useCases.clearUpcoming}>{pageCopy.clearQueue}</MusicPill>} />
      {rows.length === 0 ? (
        <TrackListStatus>
          <p>{pageCopy.queueEmpty}</p>
        </TrackListStatus>
      ) : (
        <QueueList
          label={viewTitles.queue}
          tracks={rows}
          current={entry ? { id: entry.id, isPlaying } : null}
          labels={listLabels}
          onPlay={useCases.playEntry}
          onLike={like}
          onMove={useCases.moveEntry}
          onRemove={useCases.removeEntry}
        />
      )}
    </>
  );
}

function PlaylistView({ id }: { id: string }) {
  const { useCases } = useMusicModule();
  const { links, renamePlaylist, removePlaylist } = useMusicPage();
  const playlist = useMusic((state) => (state.openPlaylist?.id === id ? state.openPlaylist : null));
  const status = playlist?.status ?? 'loading';
  const tracks = playlist?.tracks ?? [];
  return (
    <>
      <MusicViewHeader
        title={playlist?.title || playlistCopy.title}
        actions={
          status === 'ready' && (
            <>
              <MusicIconButton label={playlistCopy.rename} aria-haspopup="dialog" onClick={renamePlaylist}>
                <Pencil aria-hidden="true" strokeWidth={1.8} />
              </MusicIconButton>
              <MusicIconButton label={playlistCopy.remove} aria-haspopup="dialog" onClick={removePlaylist}>
                <Trash2 aria-hidden="true" strokeWidth={1.8} />
              </MusicIconButton>
              {tracks.length > 0 && <PlayAll onPress={() => useCases.playAll(tracks.map((track) => track.id))} />}
            </>
          )
        }
      />
      <Tracks tracks={tracks} />
      {status === 'error' && (
        <TrackListStatus action={{ label: pageCopy.retry, onPress: () => useCases.openPlaylist(id) }}>
          <p role="alert">{pageCopy.listFailed}</p>
        </TrackListStatus>
      )}
      {status !== 'error' && tracks.length === 0 && (
        <TrackListStatus>
          <p>{status === 'loading' ? pageCopy.loading : status === 'missing' ? playlistCopy.missing : pageCopy.empty}</p>
        </TrackListStatus>
      )}
      {status === 'ready' && (
        <MusicViewLink view="library" links={links} className={`${musicPill()} mt-4`}>
          {playlistCopy.pickTracks}
        </MusicViewLink>
      )}
    </>
  );
}

/** Every view that is a list of tracks: the shelves, the results of a search, the queue, a playlist. */
export function LibraryView({ view }: { view: ListView }) {
  if (view.name === 'queue') return <QueueView />;
  if (view.name === 'playlist') return <PlaylistView key={view.id} id={view.id} />;
  return <ShelfView key={view.name} view={view.name} />;
}
