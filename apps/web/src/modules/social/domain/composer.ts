import { fail, ok, type Result } from './result';
import type { Post, PostAttachment, PostId } from './post';

/*
 * Composing a post (D-15 Social Feed, part 2/3). What the viewer may attach today: the track they are
 * listening to, or a demo illustration (no upload — there is no media backend yet).
 */
export const POST_MAX_LENGTH = 2000;

export type ComposerAttachment = Extract<PostAttachment, { kind: 'track' } | { kind: 'image' }>;

export interface Composition {
  readonly text: string;
  readonly attachment: ComposerAttachment | null;
}

export const EMPTY_COMPOSITION: Composition = { text: '', attachment: null };

export type CompositionError = 'empty-post' | 'too-long';

/** A post needs words or an attachment, and at most POST_MAX_LENGTH characters. */
export function validateComposition(composition: Composition): Result<Composition, CompositionError> {
  const text = composition.text.trim();
  if (text === '' && composition.attachment === null) return fail('empty-post');
  if (text.length > POST_MAX_LENGTH) return fail('too-long');
  return ok({ text, attachment: composition.attachment });
}

/** The author of posts made on this device (no account yet: the guest). */
export interface Viewer {
  readonly name: string;
  readonly handle: string;
}

/** A valid composition as the viewer's own post: published now, no reactions yet. */
export function composePost(id: PostId, author: Viewer, publishedAt: Date, composition: Composition): Post {
  return {
    id,
    author: { name: author.name, handle: author.handle },
    publishedAt: publishedAt.toISOString(),
    text: composition.text,
    ...(composition.attachment ? { attachment: composition.attachment } : {}),
    origin: 'self',
    likeCount: 0,
    commentCount: 0,
  };
}
