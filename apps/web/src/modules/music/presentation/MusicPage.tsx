import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { History, House, Heart, LibraryBig, ListMusic, Menu, MicVocal, Maximize2, Minimize2, MusicIconButton, MusicSearch, MusicShell, MusicSidebar, MusicTabs, MusicToast, SlidersHorizontal, type MusicSection } from '@riftroom/ui';
import { useMusicModule } from './context';
import { noteCopy, pageCopy, playlistCopy, viewTitles } from './copy';
import { HomeView } from './HomeView';
import { useMusic } from './hooks';
import { LibraryView } from './LibraryView';
import { MoreDialog, PlaylistDialog, TrackDialog, type MusicDialogState } from './MusicDialogs';
import { MusicPageContext, type MusicPageActions, type MusicPageSlots } from './page-context';
import { Player } from './Player';
import { NowView, SoundView } from './panels';
import { HOME_VIEW, isImmersive, isPanel, parseView, playlistView, viewKey, viewParam, type MusicView } from './views';

const section = (view: Exclude<MusicView['name'], 'playlist'>, icon: MusicSection['icon']): MusicSection => ({ view, label: viewTitles[view], icon });
const HOME = section('home', House);
const LIBRARY = section('library', LibraryBig);
const QUEUE = section('queue', ListMusic);
const SOUND = section('sound', SlidersHorizontal);
const SECTIONS = [HOME, LIBRARY, section('liked', Heart), section('recent', History)];
const FOOTER = [QUEUE, SOUND];
const TABS = [HOME, LIBRARY, QUEUE, SOUND];
const MORE = [section('liked', Heart), section('recent', History), section('lyrics', MicVocal), section('now', Maximize2)];

/** Long enough to read, as in the design; a failure stays longer. */
const NOTE_MS = 2_500;

function Note() {
  const note = useMusic((state) => state.note);
  const [seen, setSeen] = useState(note?.id ?? 0);
  useEffect(() => {
    if (!note || note.id <= seen) return;
    const timer = setTimeout(() => setSeen(note.id), note.kind.endsWith('failed') || note.kind.endsWith('limit') ? 2 * NOTE_MS : NOTE_MS);
    return () => clearTimeout(timer);
  }, [note, seen]);
  return <MusicToast>{note && note.id > seen ? noteCopy[note.kind] : null}</MusicToast>;
}

/** Keys of the player, when no control under the focus needs them itself. */
const ownsKeys = 'input, select, textarea, button, a, [role="slider"], [role="dialog"], [contenteditable="true"]';

/** The Music page: which view is open is in the address; everything it shows lives in the module, outside React. */
export function MusicPage({ param, slots, onOpen, onCollapse }: { param: string | null; slots: MusicPageSlots; onOpen: (param: string | null) => void; onCollapse?: () => void }) {
  const { useCases } = useMusicModule();
  const view = useMemo(() => parseView(param), [param]);
  const key = viewKey(view);
  const signedIn = useMusic((state) => state.signedIn);
  const query = useMusic((state) => state.query);
  const coverUrl = useMusic((state) => state.backdropUrl);
  const playlists = useMusic((state) => state.playlists);
  const [dialog, setDialog] = useState<MusicDialogState | null>(null);
  const scroll = useRef<HTMLDivElement>(null);

  // The dialogs have no trigger of their own, and one may lead to another: focus goes back to what opened the first.
  const opener = useRef<Element | null>(null);
  const show = useCallback((next: MusicDialogState) => {
    opener.current ??= document.activeElement;
    setDialog(next);
  }, []);
  useEffect(() => {
    if (dialog || !opener.current) return;
    if (document.activeElement === document.body && opener.current instanceof HTMLElement) opener.current.focus();
    opener.current = null;
  }, [dialog]);

  // Where a closed panel leads back to: the last view that is not a panel itself.
  const [under, setUnder] = useState(HOME_VIEW);
  if (!isPanel(view.name) && under !== key) setUnder(key);

  // The Workspace hands over a new callback with every render of its own; the effects below need a stable one.
  const latest = useRef(onOpen);
  useLayoutEffect(() => {
    latest.current = onOpen;
  });
  const open = useCallback((next: string) => latest.current(viewParam(next)), []);
  const { hrefOf } = slots;
  const closePanel = useCallback(() => open(under), [open, under]);
  const actions = useMemo<MusicPageActions>(
    () => ({
      links: { hrefOf: (next) => hrefOf(viewParam(next)), open },
      closePanel,
      openTrack: (trackId) => show({ kind: 'track', trackId }),
      createPlaylist: () => show({ kind: 'create', withTrack: null }),
      renamePlaylist: () => show({ kind: 'rename' }),
      removePlaylist: () => show({ kind: 'remove' }),
    }),
    [hrefOf, open, closePanel, show],
  );

  // The playlist of the address is the one in the store.
  const playlistId = view.name === 'playlist' ? view.id : null;
  useEffect(() => {
    if (signedIn) useCases.openPlaylist(playlistId);
  }, [useCases, playlistId, signedIn]);

  // Leaving the results empties the field; an address of a search that was not made has nothing to show either.
  useEffect(() => {
    if (view.name !== 'search') useCases.setQuery('');
  }, [useCases, view.name]);

  // Another view: from its top (the Workspace then puts back a remembered offset), with focus on its name — unless the
  // listener is still at a control that has not gone away: the search field, the player.
  const shownKey = useRef(key);
  useLayoutEffect(() => {
    if (shownKey.current === key) return;
    shownKey.current = key;
    if (scroll.current) scroll.current.scrollTop = 0;
    if (document.activeElement?.closest('search, [data-slot="music-player"], [role="dialog"]')) return;
    // Home has no name of its own on the page: there it is the hidden heading of the module.
    const title = scroll.current?.querySelector<HTMLElement>('[data-slot="music-view-title"]') ?? scroll.current?.querySelector('h2');
    title?.focus({ preventScroll: true });
  }, [key]);

  const search = (text: string) => {
    useCases.setQuery(text);
    const next = text === '' ? HOME_VIEW : 'search';
    if (next !== key) open(next);
  };

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('[role="dialog"]')) return;
      if (event.key === 'Escape' && isPanel(view.name) && !(target instanceof Element && target.matches('input, select, textarea'))) closePanel();
      if (event.key !== ' ' || event.repeat || (target instanceof Element && target.closest(ownsKeys))) return;
      event.preventDefault();
      useCases.togglePlay();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [useCases, view.name, closePanel]);

  const { links } = actions;
  return (
    <MusicPageContext value={actions}>
      <MusicShell
        label={slots.label}
        title={pageCopy.title}
        coverUrl={coverUrl}
        immersive={signedIn && isImmersive(view.name)}
        scrollRef={scroll}
        sidebar={
          <MusicSidebar
            label={pageCopy.sections}
            brand={pageCopy.brand}
            homeView={HOME_VIEW}
            sections={SECTIONS}
            footerSections={FOOTER}
            current={key}
            links={links}
            playlistsLabel={playlistCopy.title}
            playlists={playlists.items.map(({ id, title, coverUrl: cover }) => ({ id, title, view: playlistView(id), ...(cover !== null && { coverUrl: cover }) }))}
            createLabel={playlistCopy.create}
            onCreate={signedIn ? actions.createPlaylist : undefined}
            note={playlists.status === 'error' && <p className="px-[13px] pb-2 text-[13px] text-music-dim">{playlistCopy.failed}</p>}
          />
        }
        search={<MusicSearch label={pageCopy.search} placeholder={pageCopy.searchPlaceholder} value={query} disabled={!signedIn} onChange={search} />}
        appNavigation={slots.navigation}
        account={
          <>
            {onCollapse && (
              <MusicIconButton label={pageCopy.collapse} onClick={onCollapse} className="@max-music-phone/music:hidden">
                <Minimize2 aria-hidden="true" strokeWidth={1.8} />
              </MusicIconButton>
            )}
            {slots.account}
          </>
        }
        player={
          <>
            <Player view={view.name} onOpen={open} onClosePanel={closePanel} />
            <Note />
          </>
        }
        tabs={
          <MusicTabs label={pageCopy.sections} sections={TABS} current={key} links={links} more={{ label: pageCopy.more, icon: Menu, onOpen: () => show({ kind: 'more' }) }} />
        }
      >
        {!signedIn ? (
          <p className="px-4 py-[75px] text-center text-music-dim">{pageCopy.locked}</p>
        ) : view.name === 'home' ? (
          <HomeView />
        ) : view.name === 'sound' ? (
          <SoundView />
        ) : view.name === 'now' || view.name === 'lyrics' ? (
          <NowView text={view.name === 'lyrics'} />
        ) : (
          <LibraryView view={view} />
        )}
      </MusicShell>
      {dialog?.kind === 'more' && <MoreDialog sections={MORE} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'track' && <TrackDialog trackId={dialog.trackId} onClose={() => setDialog(null)} onNewPlaylist={(withTrack) => show({ kind: 'create', withTrack })} />}
      {(dialog?.kind === 'create' || dialog?.kind === 'rename' || dialog?.kind === 'remove') && <PlaylistDialog dialog={dialog} onClose={() => setDialog(null)} />}
    </MusicPageContext>
  );
}
