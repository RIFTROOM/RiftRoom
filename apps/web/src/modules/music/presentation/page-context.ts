import { createContext, use, type ReactNode } from 'react';
import type { MusicLinks } from '@riftroom/ui';

/** What the Workspace hands a page with a frame of its own: the app's navigation and account, ready to be placed. */
export interface MusicPageSlots {
  readonly label: string;
  readonly navigation: ReactNode;
  readonly account: ReactNode;
  readonly hrefOf: (param: string | null) => string;
}

/** What the views of the page may ask of the page itself. */
export interface MusicPageActions {
  readonly links: MusicLinks;
  /** Back to the view under a panel (Now Playing, the text, the sound). */
  readonly closePanel: () => void;
  /** The dialog with everything that can be done with a track. */
  readonly openTrack: (trackId: string) => void;
  readonly createPlaylist: () => void;
  readonly renamePlaylist: () => void;
  readonly removePlaylist: () => void;
}

export const MusicPageContext = createContext<MusicPageActions | null>(null);

export function useMusicPage(): MusicPageActions {
  const value = use(MusicPageContext);
  if (!value) throw new Error('RIFTROOM: a Music view is rendered outside <MusicPage>.');
  return value;
}
