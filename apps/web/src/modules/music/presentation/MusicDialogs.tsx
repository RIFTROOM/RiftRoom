import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ListEnd,
  ListMusic,
  ListPlus,
  MusicDialog,
  MusicDialogAction,
  MusicNameForm,
  MusicPill,
  MusicSectionLink,
  Plus,
  TrackCover,
  type MusicSection,
} from '@riftroom/ui';
import { PLAYLIST_TITLE_MAX_LENGTH, type PlaylistSummary } from '../application/ports/playlist-library.port';
import { currentItem } from '../domain/queue';
import type { Track } from '../domain/track';
import { useMusicModule } from './context';
import { pageCopy, playlistCopy, trackCopy } from './copy';
import { asTrackId, useMusic } from './hooks';
import { useMusicPage } from './page-context';
import { playlistView } from './views';

export type MusicDialogState =
  | { readonly kind: 'more' }
  | { readonly kind: 'track'; readonly trackId: string }
  | { readonly kind: 'create'; readonly withTrack: string | null }
  | { readonly kind: 'rename' }
  | { readonly kind: 'remove' };

const label = 'mt-3.5 mb-1.5 px-2.5 text-sm text-music-dim';

/** The phone's "more": the sections without a tab, and the playlists. */
export function MoreDialog({ sections, onClose }: { sections: readonly MusicSection[]; onClose: () => void }) {
  const { links, createPlaylist } = useMusicPage();
  const playlists = useMusic((state) => state.playlists.items);
  const signedIn = useMusic((state) => state.signedIn);
  const go = {
    ...links,
    open: (view: string) => {
      onClose();
      links.open(view);
    },
  };
  return (
    <MusicDialog title={pageCopy.title} closeLabel={pageCopy.close} onClose={onClose}>
      {sections.map((section) => (
        <MusicSectionLink key={section.view} section={section} current="" links={go} />
      ))}
      {signedIn && (
        <>
          <h3 className={label}>{playlistCopy.title}</h3>
          {playlists.map(({ id, title }) => (
            <MusicSectionLink key={id} section={{ view: playlistView(id), label: title, icon: ListMusic }} current="" links={go} />
          ))}
          <MusicDialogAction icon={Plus} onClick={createPlaylist}>
            {playlistCopy.new}
          </MusicDialogAction>
        </>
      )}
    </MusicDialog>
  );
}

/** Any track the page can show: the lists and the queue hold them all. */
const findTrack = (state: Parameters<Parameters<typeof useMusic>[0]>[0], id: string): Track | undefined =>
  Object.values(state.shelves)
    .flatMap(({ tracks }) => tracks)
    .concat(state.openPlaylist?.tracks ?? [])
    .find((track) => track.id === id) ?? state.queue.items.find(({ track }) => track.id === id)?.track;

/** What can be done with a track: its place in the queue and in the playlists. */
export function TrackDialog({ trackId, onClose, onNewPlaylist }: { trackId: string; onClose: () => void; onNewPlaylist: (trackId: string) => void }) {
  const { useCases } = useMusicModule();
  const id = asTrackId(trackId);
  // The track stays the same while the dialog is open, even if its list has changed meanwhile.
  const [track] = useState(useMusic((state) => findTrack(state, trackId)));
  const isCurrent = useMusic((state) => currentItem(state.queue)?.track.id === trackId);
  const open = useMusic((state) => state.openPlaylist);
  const [marked, setMarked] = useState<readonly PlaylistSummary[] | null | 'loading'>('loading');
  const place = open?.tracks.findIndex((one) => one.id === trackId) ?? -1;

  useEffect(() => {
    const request = new AbortController();
    void useCases.playlistsOf(id, request.signal).then((playlists) => !request.signal.aborted && setMarked(playlists));
    return () => request.abort();
  }, [useCases, id]);

  const toggle = async (playlist: PlaylistSummary) => {
    const included = !playlist.contains;
    const mark = (contains: boolean) => setMarked((now) => (Array.isArray(now) ? now.map((one: PlaylistSummary) => (one.id === playlist.id ? { ...one, contains } : one)) : now));
    mark(included);
    if (!(await useCases.setInPlaylist(playlist.id, id, included))) mark(!included);
  };
  if (!track) return null;
  return (
    <MusicDialog title={pageCopy.title} closeLabel={pageCopy.close} onClose={onClose}>
      <div className="mb-2 flex items-center gap-3 px-2.5">
        <TrackCover track={{ id: track.id, coverUrl: track.coverUrl }} eager className="size-12 rounded-[9px]" />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold [overflow-wrap:anywhere]">{track.title}</p>
          <p className="text-sm text-music-dim">{track.artists.join(', ')}</p>
          {track.attribution && <p className="mt-0.5 text-xs [overflow-wrap:anywhere] text-music-dim">{track.attribution}</p>}
        </div>
      </div>
      {!isCurrent && (
        <MusicDialogAction
          icon={ListPlus}
          onClick={() => {
            useCases.enqueueNext(id);
            onClose();
          }}
        >
          {trackCopy.next}
        </MusicDialogAction>
      )}
      <MusicDialogAction
        icon={ListEnd}
        onClick={() => {
          useCases.enqueue(id);
          onClose();
        }}
      >
        {trackCopy.last}
      </MusicDialogAction>
      {open && place !== -1 && (
        <>
          <MusicDialogAction icon={ArrowUp} disabled={place === 0} onClick={() => useCases.moveInPlaylist(id, -1)}>
            {playlistCopy.moveUp}
          </MusicDialogAction>
          <MusicDialogAction icon={ArrowDown} disabled={place === open.tracks.length - 1} onClick={() => useCases.moveInPlaylist(id, 1)}>
            {playlistCopy.moveDown}
          </MusicDialogAction>
        </>
      )}
      <h3 className={label}>{playlistCopy.title}</h3>
      {marked === 'loading' && <p className="px-2.5 py-2 text-sm text-music-dim">{pageCopy.loading}</p>}
      {marked === null && (
        <p role="alert" className="px-2.5 py-2 text-sm text-music-dim">
          {playlistCopy.failed}
        </p>
      )}
      {Array.isArray(marked) &&
        (marked as readonly PlaylistSummary[]).map((playlist) => (
          <MusicDialogAction key={playlist.id} icon={playlist.contains ? Check : Plus} pressed={playlist.contains === true} onClick={() => void toggle(playlist)}>
            {playlist.title}
          </MusicDialogAction>
        ))}
      <MusicDialogAction icon={Plus} onClick={() => onNewPlaylist(trackId)}>
        {playlistCopy.new}
      </MusicDialogAction>
    </MusicDialog>
  );
}

/** A new playlist, another name for the open one, or its end. */
export function PlaylistDialog({ dialog, onClose }: { dialog: Extract<MusicDialogState, { kind: 'create' | 'rename' | 'remove' }>; onClose: () => void }) {
  const { useCases } = useMusicModule();
  const { links } = useMusicPage();
  const open = useMusic((state) => state.openPlaylist);

  if (dialog.kind === 'create') {
    const create = async (title: string) => {
      const id = await useCases.createPlaylist(title, dialog.withTrack === null ? null : asTrackId(dialog.withTrack));
      if (id === null) return;
      onClose();
      links.open(playlistView(id));
    };
    return (
      <MusicDialog title={playlistCopy.new} closeLabel={pageCopy.close} onClose={onClose}>
        <MusicNameForm label={playlistCopy.name} submitLabel={playlistCopy.submit} maxLength={PLAYLIST_TITLE_MAX_LENGTH} onSubmit={create} />
      </MusicDialog>
    );
  }
  if (!open) return null;
  if (dialog.kind === 'rename') {
    return (
      <MusicDialog title={playlistCopy.rename} closeLabel={pageCopy.close} onClose={onClose}>
        <MusicNameForm
          label={playlistCopy.name}
          submitLabel={playlistCopy.save}
          initial={open.title}
          maxLength={PLAYLIST_TITLE_MAX_LENGTH}
          onSubmit={async (title) => {
            if (await useCases.renamePlaylist(open.id, title)) onClose();
          }}
        />
      </MusicDialog>
    );
  }
  const remove = async () => {
    if (!(await useCases.removePlaylist(open.id))) return;
    onClose();
    links.open('library');
  };
  return (
    <MusicDialog title={playlistCopy.remove} description={playlistCopy.removeQuestion(open.title)} closeLabel={pageCopy.close} onClose={onClose}>
      <div className="flex flex-wrap gap-2.5">
        <MusicPill variant="primary" onClick={() => void remove()}>
          {playlistCopy.removeConfirm}
        </MusicPill>
        <MusicPill onClick={onClose}>{playlistCopy.cancel}</MusicPill>
      </div>
    </MusicDialog>
  );
}
