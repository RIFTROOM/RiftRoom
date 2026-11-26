import { conversationId, type ConversationId } from './ids';
import { fail, ok, type Result } from './result';

/**
 * A conversation as the demo Chat shows it. Labels (`lastActivityLabel`) are already formatted:
 * there is no clock or server time in the demo yet — those arrive with the Chat backend.
 */
export interface Conversation {
  readonly id: ConversationId;
  readonly title: string;
  /** Last message, as shown in the list. */
  readonly preview: string;
  readonly lastActivityLabel: string;
  readonly unreadCount: number;
}

export type ConversationError = 'invalid-conversation-id' | 'empty-title' | 'invalid-unread-count';

/** Validates raw data (from an adapter) into a Conversation. */
export function createConversation(input: {
  id: string;
  title: string;
  preview: string;
  lastActivityLabel: string;
  unreadCount?: number;
}): Result<Conversation, ConversationError> {
  const id = conversationId(input.id);
  if (!id.ok) return id;
  if (input.title.trim() === '') return fail('empty-title');
  const unreadCount = input.unreadCount ?? 0;
  if (!Number.isInteger(unreadCount) || unreadCount < 0) return fail('invalid-unread-count');
  return ok({ id: id.value, title: input.title.trim(), preview: input.preview, lastActivityLabel: input.lastActivityLabel, unreadCount });
}

/**
 * The conversation a route parameter points to — `undefined` when there is no parameter, it is not
 * a valid id, or no such conversation exists (the Chat then shows "select a conversation").
 */
export function findConversation(conversations: readonly Conversation[], rawId: string | null): Conversation | undefined {
  if (rawId === null) return undefined;
  const id = conversationId(rawId);
  return id.ok ? conversations.find((conversation) => conversation.id === id.value) : undefined;
}

/** Conversations matching the search text (title or last message), case- and space-insensitive. */
export function searchConversations(conversations: readonly Conversation[], query: string): readonly Conversation[] {
  const needle = query.trim().toLocaleLowerCase('uk');
  if (needle === '') return conversations;
  return conversations.filter(
    (conversation) => conversation.title.toLocaleLowerCase('uk').includes(needle) || conversation.preview.toLocaleLowerCase('uk').includes(needle),
  );
}
