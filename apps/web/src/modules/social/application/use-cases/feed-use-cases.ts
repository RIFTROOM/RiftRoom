import { postId, type PostId } from '../../domain/post';
import type { FeedPort } from '../ports/feed.port';
import type { FeedStore } from '../state/feed-store';

export interface FeedUseCaseDeps {
  readonly api: FeedPort;
  readonly store: FeedStore;
}

/** Feed use cases — the port and the store only (no React, no router, no Workspace). */
export function createFeedUseCases({ api, store }: FeedUseCaseDeps) {
  let disposed = false;
  let loading: Promise<void> | undefined;

  /** Loads the posts: once; concurrent calls share the request; again only after an error. */
  function loadFeed(): Promise<void> {
    if (disposed || store.getState().status === 'ready') return Promise.resolve();
    loading ??= (async () => {
      store.setState({ status: 'loading' });
      try {
        const posts = await api.listPosts();
        if (!disposed) store.setState({ posts, status: 'ready' });
      } catch {
        if (!disposed) store.setState({ status: 'error' });
      } finally {
        loading = undefined;
      }
    })();
    return loading;
  }

  /** The viewer's like (local demo state). Unknown or invalid ids are ignored. */
  function toggleLike(rawId: string): void {
    if (disposed) return;
    const id = postId(rawId);
    if (!id.ok || !store.getState().posts.some((post) => post.id === id.value)) return;
    const key: PostId = id.value;
    store.setState(({ liked }) => {
      const { [key]: was, ...rest } = liked;
      return { liked: was ? rest : { ...liked, [key]: true } };
    });
  }

  function dispose(): void {
    disposed = true;
  }

  return { loadFeed, toggleLike, dispose };
}

export type FeedUseCases = ReturnType<typeof createFeedUseCases>;
