import type { AuthModuleApi, AuthUser } from '../../modules/auth';
import type { Viewer, ViewerPort } from '../../modules/social';

/** Author of posts made on this device without a session. */
export const GUEST_VIEWER: Viewer = { name: 'Гість', handle: '@guest' };

/** "demo@riftroom.example" → "@demo" — a display handle derived from the address (no usernames yet). */
function handleOf(user: AuthUser): string {
  return `@${user.email.split('@')[0] ?? 'user'}`;
}

/**
 * The Feed's viewer, read from the Auth module's store. Lives in the composition root so Social never
 * depends on Auth's internals and its domain knows no Auth at all (rule F2): the two meet only
 * through this port. `current()` returns the same object until the signed-in user changes, so React's
 * useSyncExternalStore does not re-render for nothing.
 */
export function createViewerFromAuth(auth: Pick<AuthModuleApi, 'store'>): ViewerPort {
  let cachedUser: AuthUser | null = null;
  let cached: Viewer = GUEST_VIEWER;
  return {
    current() {
      const user = auth.store.getState().session?.user ?? null;
      if (user !== cachedUser) {
        cachedUser = user;
        cached = user ? { name: user.displayName, handle: handleOf(user) } : GUEST_VIEWER;
      }
      return cached;
    },
    subscribe(listener) {
      return auth.store.subscribe((state, previous) => {
        if (state.session?.user !== previous.session?.user) listener();
      });
    },
  };
}
