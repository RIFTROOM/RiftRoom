import { messageId, type ConversationId, type MessageId } from './ids';
import { fail, ok, type Result } from './result';

export interface Message {
  readonly id: MessageId;
  readonly conversationId: ConversationId;
  readonly authorName: string;
  /** Sent by the current user. */
  readonly own: boolean;
  readonly text: string;
  readonly sentAtLabel: string;
}

export type MessageError = 'invalid-message-id' | 'empty-text';

export function createMessage(
  conversationId: ConversationId,
  input: { id: string; authorName: string; own?: boolean; text: string; sentAtLabel: string },
): Result<Message, MessageError> {
  const id = messageId(input.id);
  if (!id.ok) return id;
  if (input.text.trim() === '') return fail('empty-text');
  return ok({ id: id.value, conversationId, authorName: input.authorName, own: input.own ?? false, text: input.text, sentAtLabel: input.sentAtLabel });
}
