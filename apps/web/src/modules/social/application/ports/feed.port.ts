import type { Post } from '../../domain/post';

/** The Feed's source of posts. Demo adapter today; the Social backend (HTTP) later. */
export interface FeedPort {
  listPosts(): Promise<readonly Post[]>;
}
