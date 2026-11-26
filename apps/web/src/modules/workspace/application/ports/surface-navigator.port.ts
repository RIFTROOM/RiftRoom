/**
 * The Workspace reads and changes the current surface only through this port. The URL is the
 * source of truth for the Stage (ADR-0003); the adapter is React Router in the app and an
 * in-memory history in tests. No router types leak into the module.
 */
export interface SurfaceNavigatorPort {
  /** Current location path (`/chat/c1`). */
  currentPath(): string;
  /** Called after every location change (navigation, Back / Forward). Returns an unsubscribe. */
  subscribe(listener: (path: string) => void): () => void;
  /** Push (default) or replace a history entry. */
  navigate(path: string, options?: { replace?: boolean }): void;
}
