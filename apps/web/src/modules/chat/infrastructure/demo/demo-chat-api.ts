import type { ChatApiPort } from '../../application/ports/chat-api.port';
import { createConversation, type Conversation } from '../../domain/conversation';
import type { ConversationId } from '../../domain/ids';
import { createMessage, type Message } from '../../domain/message';
import { DEMO_CONVERSATIONS, DEMO_MESSAGES } from './demo-conversations';

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: string }, what: string): T {
  if (!result.ok) throw new Error(`Demo chat data: invalid ${what} (${result.error}).`);
  return result.value;
}

/**
 * Demo ChatApiPort: conversations and messages in memory (MVP.md). No network, no WebSocket.
 * Wired only by app/composition/adapters.demo.ts in the demo build (rule F9). Returns fresh copies,
 * like a network adapter would.
 */
export function createDemoChatApi(): ChatApiPort {
  const conversations: readonly Conversation[] = DEMO_CONVERSATIONS.map((raw) => unwrap(createConversation(raw), `conversation ${raw.id}`));
  const messages = new Map<ConversationId, readonly Message[]>(
    conversations.map((conversation) => [
      conversation.id,
      (DEMO_MESSAGES[conversation.id] ?? []).map((raw) => unwrap(createMessage(conversation.id, raw), `message ${raw.id}`)),
    ]),
  );
  return {
    listConversations: async () => structuredClone(conversations),
    listMessages: async (conversationId) => structuredClone(messages.get(conversationId) ?? []),
  };
}
