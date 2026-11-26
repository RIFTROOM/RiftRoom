// Contract of ChatApiPort (rule L7): every adapter — the demo one today, the HTTP one later — must
// pass this suite. Test-only code.
import { describe, expect, it } from 'vitest';
import type { ChatApiPort } from '../application/ports/chat-api.port';
import { conversationId } from '../domain/ids';

export function describeChatApiContract(name: string, create: () => ChatApiPort) {
  describe(`ChatApiPort contract — ${name}`, () => {
    it('lists conversations with valid, unique ids and non-empty titles', async () => {
      const conversations = await create().listConversations();
      expect(conversations.length).toBeGreaterThan(0);
      const ids = conversations.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const c of conversations) {
        expect(conversationId(c.id).ok).toBe(true);
        expect(c.title.trim()).not.toBe('');
        expect(Number.isInteger(c.unreadCount) && c.unreadCount >= 0).toBe(true);
      }
    });

    it('lists the messages of each conversation: belonging to it, unique ids, non-empty text', async () => {
      const api = create();
      for (const conversation of await api.listConversations()) {
        const messages = await api.listMessages(conversation.id);
        expect(new Set(messages.map((m) => m.id)).size).toBe(messages.length);
        for (const message of messages) {
          expect(message.conversationId).toBe(conversation.id);
          expect(message.text.trim()).not.toBe('');
        }
      }
    });

    it('an unknown conversation has no messages (no throw)', async () => {
      const unknown = conversationId('does-not-exist');
      if (!unknown.ok) throw new Error('fixture');
      await expect(create().listMessages(unknown.value)).resolves.toEqual([]);
    });

    it('returns copies: mutating a result does not change what the adapter returns next', async () => {
      const api = create();
      const first = (await api.listConversations()) as unknown as { title: string }[];
      const original = first[0]?.title;
      if (first[0]) first[0].title = 'changed';
      expect((await api.listConversations())[0]?.title).toBe(original);
    });
  });
}
