import type { AuthModuleApi } from '../../modules/auth';
import type { MusicModuleApi } from '../../modules/music';
import { accountOf } from './realtime-session';

/**
 * Binds the real music library to the Auth module (composition root: neither knows the other). The library, the queue and
 * the sound belong to the signed-in account: another account or none stops the sound and empties the lists at once.
 * Returns the unbinding.
 */
export function bindMusicToSession({ auth, music }: { auth: AuthModuleApi; music: MusicModuleApi }): () => void {
  const { player } = music;
  if (!player) return () => undefined;
  player.setAccount(accountOf(auth.store.getState()));
  return auth.store.subscribe((state) => player.setAccount(accountOf(state)));
}
