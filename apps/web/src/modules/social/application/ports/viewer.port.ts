import type { Viewer } from '../../domain/composer';

/**
 * Who is using the Feed right now — the author of posts made here and the composer's avatar.
 * Implemented by the composition root over the Auth module (Social never imports Auth's internals,
 * and its domain knows no Auth at all): the signed-in demo profile, or the guest.
 */
export interface ViewerPort {
  /** The same object until the viewer changes (useSyncExternalStore-safe). */
  current(): Viewer;
  /** Called when `current()` may have changed; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** A viewer that never changes (tests; an app without accounts). */
export function fixedViewer(viewer: Viewer): ViewerPort {
  return { current: () => viewer, subscribe: () => () => {} };
}
