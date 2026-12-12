/** "Liked" of one user. Every method takes the user's id: there is no way to ask for anybody's likes at large. */
export interface LikeRepository {
  /** Idempotent: liking twice keeps the first time. */
  add(userId: string, trackId: string, at: Date): Promise<void>;
  /** Idempotent. */
  remove(userId: string, trackId: string): Promise<void>;
  /** Newest like first; up to `limit` track ids after `cursor` (null — from the start; InvalidCursorError — not ours). */
  list(userId: string, page: { limit: number; cursor: string | null }): Promise<{ trackIds: string[]; nextCursor: string | null }>;
  /** Which of these tracks the user liked. */
  likedAmong(userId: string, trackIds: readonly string[]): Promise<Set<string>>;
}

export const LIKE_REPOSITORY = Symbol('LikeRepository');
