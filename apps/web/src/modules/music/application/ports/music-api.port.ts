import type { MusicQueue } from '../../domain/queue';

/**
 * Music catalogue as far as the current (demo) Workspace needs it: the listening queue — the current
 * track and what comes next. Search, library, playlists and per-track lookups arrive with the
 * features that use them (and the backend `music` module, ADR-0004 §3).
 */
export interface MusicApiPort {
  getQueue(): Promise<MusicQueue>;
}
