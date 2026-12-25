import type { AuthModuleApi } from '../../modules/auth';
import type { MusicModuleApi } from '../../modules/music';
import type { PlaybackControlPort } from '../../modules/playback';
import type { MusicAdapters } from './adapters';
import { accountOf } from './realtime-session';

/** Whose the demo library is: the tab's, whoever is signed in. */
const TAB = 'tab';

/**
 * Binds the music library to the Auth module (composition root: neither knows the other). The library, the queue and the
 * sound belong to the signed-in account: another account or none stops the sound and empties the lists at once. A library
 * that is `open` (the demo) belongs to the tab instead. Returns the unbinding.
 */
export function bindMusicToSession({
  auth,
  music,
  controls,
  open,
}: {
  auth: AuthModuleApi;
  music: Pick<MusicModuleApi, 'useCases'>;
  controls: Pick<PlaybackControlPort, 'setQueue'>;
  open?: MusicAdapters['open'];
}): () => void {
  if (open) {
    music.useCases.setAccount(TAB);
    controls.setQueue(open.trackIds, { autoplay: false, positionMs: open.positionMs });
    return () => undefined;
  }
  music.useCases.setAccount(accountOf(auth.store.getState()));
  return auth.store.subscribe((state) => music.useCases.setAccount(accountOf(state)));
}
