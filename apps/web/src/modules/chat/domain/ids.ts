import { fail, ok, type Result } from './result';

/*
 * Identifiers of the Chat domain. Opaque, validated once at the boundary (URL, adapter), then typed:
 * a ConversationId can never be confused with a MessageId or an arbitrary string.
 */
export type ConversationId = string & { readonly __brand: 'ConversationId' };
export type MessageId = string & { readonly __brand: 'MessageId' };

/** Same alphabet as the Workspace route parameter: ids only, never free text or personal data. */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function conversationId(raw: string): Result<ConversationId, 'invalid-conversation-id'> {
  return ID.test(raw) ? ok(raw as ConversationId) : fail('invalid-conversation-id');
}

export function messageId(raw: string): Result<MessageId, 'invalid-message-id'> {
  return ID.test(raw) ? ok(raw as MessageId) : fail('invalid-message-id');
}
