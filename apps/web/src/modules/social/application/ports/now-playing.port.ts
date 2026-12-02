import type { ComposerAttachment } from '../../domain/composer';

/**
 * The track the viewer is listening to, to share it in a post. Implemented by the composition root
 * over the Music module (Social does not depend on Music — rule F2); null when nothing is loaded.
 */
export interface NowPlayingPort {
  current(): Extract<ComposerAttachment, { kind: 'track' }> | null;
  /** Called when `current()` may have changed; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}
