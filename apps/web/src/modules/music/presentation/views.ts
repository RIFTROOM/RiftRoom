/** What the Music page shows, as its address says: `/music/<view>`; `home` is `/music` itself. */
const FIXED_VIEWS = ['library', 'liked', 'recent', 'search', 'queue', 'sound', 'now', 'lyrics'] as const;
type FixedView = (typeof FIXED_VIEWS)[number];

type ViewNamed<Name> = Name extends string ? { readonly name: Name } : never;
export type MusicView = ViewNamed<'home' | FixedView> | { readonly name: 'playlist'; readonly id: string };

const PLAYLIST = 'playlist-';
export const playlistView = (id: string) => `${PLAYLIST}${id}`;
export const HOME_VIEW = 'home';

/** An address that means nothing here is the home view: the Workspace has already checked its form. */
export function parseView(param: string | null): MusicView {
  if (param?.startsWith(PLAYLIST) && param.length > PLAYLIST.length) return { name: 'playlist', id: param.slice(PLAYLIST.length) };
  const name = FIXED_VIEWS.find((view) => view === param) ?? 'home';
  return { name } as MusicView;
}

export const viewKey = (view: MusicView): string => (view.name === 'playlist' ? playlistView(view.id) : view.name);
export const viewParam = (key: string): string | null => (key === HOME_VIEW ? null : key);

/** One thing on the whole page, opened over the view it was opened from. */
export const isPanel = (name: MusicView['name']): boolean => name === 'now' || name === 'lyrics' || name === 'sound';
export const isImmersive = (name: MusicView['name']): boolean => name === 'now' || name === 'lyrics';
