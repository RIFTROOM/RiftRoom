import { composePost, validateComposition, type ComposerAttachment, type Viewer } from '../../domain/composer';
import { postId, type Post, type PostId } from '../../domain/post';
import type { FeedPort } from '../ports/feed.port';
import type { NowPlayingPort } from '../ports/now-playing.port';
import type { ViewerPort } from '../ports/viewer.port';
import type { FeedStore } from '../state/feed-store';

export interface FeedUseCaseDeps {
  readonly api: FeedPort;
  readonly store: FeedStore;
  /** Who posts here: the signed-in demo profile or the guest (read at the moment of publishing). */
  readonly viewer: ViewerPort;
  /** What is playing now, to attach it; optional (no Music → no track to share). */
  readonly nowPlaying?: NowPlayingPort;
  /** Injectable clock (tests). */
  readonly now?: () => Date;
}

export type PublishResult = { readonly ok: true; readonly post: Post } | { readonly ok: false; readonly error: 'empty-post' | 'too-long' };

/** Demo illustrations the composer can attach — no upload, no files (seeds of the monochrome artwork). */
export const DEMO_IMAGE: Extract<ComposerAttachment, { kind: 'image' }> = { kind: 'image', alt: 'Демо-зображення: монохромна абстрактна ілюстрація', seed: 11 };

/** Feed use cases — the ports and the store only (no React, no router, no Workspace). */
export function createFeedUseCases({ api, store, viewer, nowPlaying, now = () => new Date() }: FeedUseCaseDeps) {
  let disposed = false;
  let loading: Promise<void> | undefined;
  let sequence = 0;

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

  const allPosts = () => [...store.getState().localPosts, ...store.getState().posts];

  function known(rawId: string): PostId | undefined {
    if (disposed) return undefined;
    const id = postId(rawId);
    return id.ok && allPosts().some((post) => post.id === id.value) ? id.value : undefined;
  }

  /** The viewer's like (local demo state). Unknown or invalid ids are ignored. */
  function toggleLike(rawId: string): void {
    const id = known(rawId);
    if (!id) return;
    store.setState(({ liked }) => {
      const { [id]: was, ...rest } = liked;
      return { liked: was ? rest : { ...liked, [id]: true } };
    });
  }

  /** Hide a post from this feed (local; the author is not told). */
  function hidePost(rawId: string): void {
    const id = known(rawId);
    if (id) store.setState(({ hidden }) => ({ hidden: { ...hidden, [id]: true } }));
  }

  function undoHide(rawId: string): void {
    const id = postId(rawId);
    if (disposed || !id.ok) return;
    store.setState(({ hidden }) => {
      const { [id.value]: _was, ...rest } = hidden;
      return { hidden: rest };
    });
  }

  /** Delete one of the viewer's own posts made on this device. Other posts cannot be deleted. */
  function deleteLocalPost(rawId: string): void {
    const id = postId(rawId);
    if (disposed || !id.ok) return;
    store.setState(({ localPosts, liked }) => {
      const { [id.value]: _like, ...restLiked } = liked;
      return { localPosts: localPosts.filter((post) => post.id !== id.value), liked: restLiked };
    });
  }

  // ---- Composer ----

  function setComposerText(text: string): void {
    if (disposed) return;
    store.setState(({ composer }) => ({ composer: { ...composer, text, error: null } }));
  }

  /** Attach what is playing now. False when nothing plays (the UI disables the action then). */
  function attachNowPlaying(): boolean {
    const track = nowPlaying?.current() ?? null;
    if (disposed || !track) return false;
    store.setState(({ composer }) => ({ composer: { ...composer, attachment: track, error: null } }));
    return true;
  }

  function attachDemoImage(): void {
    if (disposed) return;
    store.setState(({ composer }) => ({ composer: { ...composer, attachment: DEMO_IMAGE, error: null } }));
  }

  function removeAttachment(): void {
    if (disposed) return;
    store.setState(({ composer }) => ({ composer: { ...composer, attachment: null } }));
  }

  function resetComposer(): void {
    if (disposed) return;
    store.setState({ composer: { text: '', attachment: null, error: null } });
  }

  /**
   * Publish the composition ON THIS DEVICE: validated, added on top of the feed, composer reset. It is
   * not sent anywhere (there is no Social backend yet) — the post is marked local in the UI.
   */
  function publishLocally(): PublishResult {
    if (disposed) return { ok: false, error: 'empty-post' };
    const { composer } = store.getState();
    const valid = validateComposition(composer);
    if (!valid.ok) {
      store.setState({ composer: { ...composer, error: valid.error } });
      return valid;
    }
    sequence += 1;
    const id = postId(`local-${sequence}`);
    if (!id.ok) throw new Error('RIFTROOM: invalid local post id');
    const post = composePost(id.value, viewer.current(), now(), valid.value);
    store.setState(({ localPosts }) => ({ localPosts: [post, ...localPosts], composer: { text: '', attachment: null, error: null } }));
    return { ok: true, post };
  }

  /** Whether something plays now that could be attached. */
  function canAttachNowPlaying(): boolean {
    return !disposed && (nowPlaying?.current() ?? null) !== null;
  }

  /** Change notifications for `canAttachNowPlaying` (useSyncExternalStore-shaped); a no-op without Music. */
  function subscribeNowPlaying(listener: () => void): () => void {
    return nowPlaying?.subscribe(listener) ?? (() => {});
  }

  /** The composer's author (useSyncExternalStore-shaped, with `subscribeViewer`). */
  function currentViewer(): Viewer {
    return viewer.current();
  }

  function subscribeViewer(listener: () => void): () => void {
    return viewer.subscribe(listener);
  }

  function dispose(): void {
    disposed = true;
  }

  return {
    loadFeed,
    toggleLike,
    hidePost,
    undoHide,
    deleteLocalPost,
    setComposerText,
    attachNowPlaying,
    attachDemoImage,
    removeAttachment,
    resetComposer,
    publishLocally,
    canAttachNowPlaying,
    subscribeNowPlaying,
    currentViewer,
    subscribeViewer,
    dispose,
  };
}

export type FeedUseCases = ReturnType<typeof createFeedUseCases>;
