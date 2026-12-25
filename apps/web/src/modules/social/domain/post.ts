import { fail, ok, type Result } from './result';

/*
 * Posts of the Feed — a deliberately small model (D-15 app shell: a demo foundation, not the social
 * backend). It carries what the Feed shows and the one rule it needs: newest first. Comments,
 * sharing, authorship rules and moderation arrive with the Social backend.
 */
export type PostId = string & { readonly __brand: 'PostId' };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function postId(raw: string): Result<PostId, 'invalid-post-id'> {
  return ID.test(raw) ? ok(raw as PostId) : fail('invalid-post-id');
}

/** Where a post comes from relative to the viewer: a friend's, a recommendation, or the viewer's own. */
export type PostOrigin = 'friend' | 'recommended' | 'self';

export type PostAttachment =
  /** `durationMs: null` when the length is unknown (as in Music, ADR-0004). */
  | { readonly kind: 'track'; readonly title: string; readonly artist: string; readonly coverUrl?: string; readonly durationMs: number | null }
  | { readonly kind: 'image'; readonly alt: string; readonly seed: number }
  | { readonly kind: 'recommendation'; readonly title: string; readonly artist: string; readonly coverUrl?: string; readonly note: string }
  /** An invitation to a listening room: who hosts it, how many are in, what plays now (if known). */
  | {
      readonly kind: 'listening-session';
      readonly roomName: string;
      readonly hostName: string;
      readonly participants: number;
      readonly track?: { readonly title: string; readonly artist: string; readonly coverUrl?: string };
    };

export interface Post {
  readonly id: PostId;
  readonly author: { readonly name: string; readonly handle: string };
  /** ISO 8601. */
  readonly publishedAt: string;
  readonly text: string;
  readonly attachment?: PostAttachment;
  readonly origin: PostOrigin;
  /** Reactions of other people (the viewer's own like is local state, added on top). */
  readonly likeCount: number;
  readonly commentCount: number;
}

export type PostError = 'invalid-post-id' | 'empty-post' | 'invalid-date' | 'invalid-count' | 'invalid-attachment';

/** Validates raw data (from an adapter) into a Post: an id, a date, and some content. */
export function createPost(input: Omit<Post, 'id'> & { id: string }): Result<Post, PostError> {
  const id = postId(input.id);
  if (!id.ok) return id;
  if (input.text.trim() === '' && !input.attachment) return fail('empty-post');
  if (Number.isNaN(Date.parse(input.publishedAt))) return fail('invalid-date');
  for (const count of [input.likeCount, input.commentCount]) if (!Number.isInteger(count) || count < 0) return fail('invalid-count');
  const attachment = input.attachment;
  if (attachment?.kind === 'listening-session' && (attachment.roomName.trim() === '' || !Number.isInteger(attachment.participants) || attachment.participants < 1)) {
    return fail('invalid-attachment');
  }
  return ok({ ...input, id: id.value, text: input.text.trim() });
}

/** The Feed's order: newest first. */
export function newestFirst(posts: readonly Post[]): readonly Post[] {
  return posts.toSorted((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}
