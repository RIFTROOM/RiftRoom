import type { ConversationId } from './ids';

/*
 * Unsent text, one per conversation (ADR-0006: it must survive Chat moving between Dock and Stage).
 * The composer without a selected conversation has its own slot, whose key is outside the id
 * alphabet — no conversation can ever share it.
 */
export const NO_CONVERSATION = ':none' as const;
export type DraftKey = ConversationId | typeof NO_CONVERSATION;
export type Drafts = Readonly<Partial<Record<DraftKey, string>>>;

export const draftKey = (conversation: ConversationId | undefined): DraftKey => conversation ?? NO_CONVERSATION;

/** Drafts with `text` for `key`; an emptied draft is removed (memory holds only real drafts). */
export function withDraft(drafts: Drafts, key: DraftKey, text: string): Drafts {
  if (text === '') {
    if (!(key in drafts)) return drafts;
    const { [key]: _removed, ...rest } = drafts;
    return rest;
  }
  return drafts[key] === text ? drafts : { ...drafts, [key]: text };
}

export const draftOf = (drafts: Drafts, key: DraftKey): string => drafts[key] ?? '';
