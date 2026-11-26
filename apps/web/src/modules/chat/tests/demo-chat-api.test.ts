import { describe, expect, it } from 'vitest';
import { createDemoChatApi } from '../infrastructure/demo';
import { describeChatApiContract } from './chat-api.contract';

describeChatApiContract('demo adapter', createDemoChatApi);

describe('demo chat data', () => {
  it('keeps the demo content of the Workspace (four conversations, c1 long enough to scroll)', async () => {
    const api = createDemoChatApi();
    const conversations = await api.listConversations();
    expect(conversations.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect((await api.listMessages(conversations[0]!.id)).length).toBe(10);
  });
});
