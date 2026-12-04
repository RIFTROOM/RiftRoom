import { describe, expect, it } from 'vitest';
import type { FeedPort } from '../application/ports/feed.port';
import { createPost, postId } from '../domain/post';

/** Contract of FeedPort — the demo adapter today, the Social HTTP adapter later (rule F9d). */
export function describeFeedContract(name: string, create: () => FeedPort) {
  describe(`FeedPort contract — ${name}`, () => {
    it('posts are valid domain posts with unique ids', async () => {
      const posts = await create().listPosts();
      expect(new Set(posts.map((post) => post.id)).size).toBe(posts.length);
      for (const post of posts) {
        expect(postId(post.id).ok).toBe(true);
        expect(createPost(structuredClone(post)).ok).toBe(true);
      }
    });

    it('returns copies: mutating a result does not change the next answer', async () => {
      const api = create();
      const first = (await api.listPosts()) as unknown as { text: string }[];
      const original = first[0]?.text;
      if (first[0]) first[0].text = 'changed';
      expect((await api.listPosts())[0]?.text).toBe(original);
    });
  });
}
