import type { FriendsActivityPort } from '../ports/friends-activity.port';
import type { FriendsStore } from '../state/friends-store';

/** Friends Activity: one snapshot load (no polling, no realtime); retry after an error. */
export function createFriendsUseCases({ api, store }: { readonly api: FriendsActivityPort; readonly store: FriendsStore }) {
  let disposed = false;
  let loading: Promise<void> | undefined;

  function loadFriendsActivity(): Promise<void> {
    if (disposed || store.getState().status === 'ready') return Promise.resolve();
    loading ??= (async () => {
      store.setState({ status: 'loading' });
      try {
        const friends = await api.listActivity();
        if (!disposed) store.setState({ friends, status: 'ready' });
      } catch {
        if (!disposed) store.setState({ status: 'error' });
      } finally {
        loading = undefined;
      }
    })();
    return loading;
  }

  function dispose(): void {
    disposed = true;
  }

  return { loadFriendsActivity, dispose };
}

export type FriendsUseCases = ReturnType<typeof createFriendsUseCases>;
