import type { Conversation } from '../../domain/conversation';
import type { ConversationId } from '../../domain/ids';
import type { Message } from '../../domain/message';

/**
 * Where the Chat reads conversations and messages from. Today: the demo adapter (in memory, MVP.md);
 * later an HTTP adapter over the API — both must pass the same contract tests
 * (`tests/chat-api.contract.ts`). Read-only: sending is not part of the demo Chat yet.
 */
export interface ChatApiPort {
  listConversations(): Promise<readonly Conversation[]>;
  /** Messages of one conversation, oldest first; an unknown conversation has none. */
  listMessages(conversationId: ConversationId): Promise<readonly Message[]>;
}
