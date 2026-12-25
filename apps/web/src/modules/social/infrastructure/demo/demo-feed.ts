import type { FeedPort } from '../../application/ports/feed.port';
import { createPost, type Post } from '../../domain/post';
import { demoPosts } from './demo-posts';
import type { DemoSong } from './demo-song';

/**
 * Demo FeedPort: posts in memory, validated through the domain (MVP.md). No network. Wired only by
 * app/composition/adapters.demo.ts in the demo build (rule F9). Returns fresh copies. `songs` — what the posts share: the
 * library of the app, the demo names no music of its own.
 */
export function createDemoFeed({ now = Date.now, songs = async () => [] }: { now?: () => number; songs?: () => Promise<readonly DemoSong[]> } = {}): FeedPort {
  return {
    listPosts: async () => {
      const posts: Post[] = [];
      for (const raw of demoPosts(now(), await songs())) {
        const post = createPost(raw);
        if (!post.ok) throw new Error(`Demo feed data: invalid post ${raw.id} (${post.error}).`);
        posts.push(post.value);
      }
      return structuredClone(posts);
    },
  };
}
