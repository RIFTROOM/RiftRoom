import { AppBackdrop } from '@riftroom/ui';
import { useMusic } from './hooks';

/** The cover of the current track behind the whole app (DESIGN D-18). One, outside the router: pages change over it. */
export function MusicBackdrop() {
  return <AppBackdrop coverUrl={useMusic((state) => state.backdropUrl)} />;
}
