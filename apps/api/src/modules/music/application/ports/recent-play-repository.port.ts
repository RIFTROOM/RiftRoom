/** What one user has played, each track once. Every method takes the user's id: nobody's listening is readable at large. */
export interface RecentPlayRepository {
  /** The track was started at this time; an earlier time than the known one changes nothing. */
  record(userId: string, trackId: string, at: Date): Promise<void>;
  /** Last played first; up to `limit` track ids after `cursor` (null — from the start; InvalidCursorError — not ours). */
  list(userId: string, page: { limit: number; cursor: string | null }): Promise<{ trackIds: string[]; nextCursor: string | null }>;
}

export const RECENT_PLAY_REPOSITORY = Symbol('RecentPlayRepository');
