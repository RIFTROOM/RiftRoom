import { describe, expect, it, vi } from 'vitest';
import type { ChatApiPort } from '../application/ports/chat-api.port';
import { createChatStore } from '../application/state/chat-store';
import { createChatUseCases } from '../application/use-cases/chat-use-cases';
import { createConversation, type Conversation } from '../domain/conversation';
import { NO_CONVERSATION } from '../domain/draft';
import type { ConversationId } from '../domain/ids';
import { createMessage, type Message } from '../domain/message';

const conversation = (raw: string, title: string): Conversation => {
  const result = createConversation({ id: raw, title, preview: `${title}: привіт`, lastActivityLabel: '12:00' });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const message = (conversationId: ConversationId, raw: string): Message => {
  const result = createMessage(conversationId, { id: raw, authorName: 'A', text: `text ${raw}`, sentAtLabel: '12:00' });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const c1 = conversation('c1', 'Олексій');
const c2 = conversation('c2', 'Марія');

/** In-memory port double; `gate` holds answers back until released. */
function fakeApi({ failConversations = false, failMessages = false } = {}) {
  const listConversations = vi.fn(async () => {
    if (failConversations) throw new Error('offline');
    return [c1, c2];
  });
  const listMessages = vi.fn(async (id: ConversationId) => {
    if (failMessages) throw new Error('offline');
    return [message(id, `m-${id}`)];
  });
  const api: ChatApiPort = { listConversations, listMessages };
  return { api, listConversations, listMessages };
}

function setup(options?: Parameters<typeof fakeApi>[0]) {
  const port = fakeApi(options);
  const store = createChatStore();
  const useCases = createChatUseCases({ api: port.api, store });
  return { ...port, store, useCases };
}

describe('loadConversations', () => {
  it('loads the list once (loading → ready); a second call does not hit the port', async () => {
    const { store, useCases, listConversations } = setup();
    const pending = useCases.loadConversations();
    expect(store.getState().conversationsStatus).toBe('loading');
    await pending;
    await useCases.loadConversations();
    expect(store.getState()).toMatchObject({ conversationsStatus: 'ready', conversations: [c1, c2] });
    expect(listConversations).toHaveBeenCalledTimes(1);
  });

  it('concurrent calls share one request', async () => {
    const { useCases, listConversations } = setup();
    await Promise.all([useCases.loadConversations(), useCases.loadConversations()]);
    expect(listConversations).toHaveBeenCalledTimes(1);
  });

  it('a failure is an error state, and the next call retries', async () => {
    const { store, useCases, listConversations } = setup({ failConversations: true });
    await useCases.loadConversations();
    expect(store.getState().conversationsStatus).toBe('error');
    await useCases.loadConversations();
    expect(listConversations).toHaveBeenCalledTimes(2);
  });
});

describe('openConversation', () => {
  it('loads the messages of the opened conversation and caches them', async () => {
    const { store, useCases, listMessages } = setup();
    await useCases.loadConversations();
    await expect(useCases.openConversation('c1')).resolves.toBe(c1);
    await useCases.openConversation('c1');
    expect(store.getState().messages[c1.id]?.map((m) => m.id)).toEqual(['m-c1']);
    expect(store.getState().messagesStatus[c1.id]).toBe('ready');
    expect(listMessages).toHaveBeenCalledTimes(1);
  });

  it('a deep link opened before the list has loaded waits for the list', async () => {
    const { store, useCases, listConversations } = setup();
    const listing = useCases.loadConversations();
    await expect(useCases.openConversation('c2')).resolves.toBe(c2);
    await listing;
    expect(listConversations).toHaveBeenCalledTimes(1);
    expect(store.getState().messagesStatus).toEqual({ c2: 'ready' });
  });

  it('opening loads the list itself when nobody has yet', async () => {
    const { useCases } = setup();
    await expect(useCases.openConversation('c1')).resolves.toBe(c1);
  });

  it.each([null, 'c9', 'bad id'])('%j — no conversation, the port is not called', async (raw) => {
    const { useCases, listMessages } = setup();
    await useCases.loadConversations();
    await expect(useCases.openConversation(raw)).resolves.toBeUndefined();
    expect(listMessages).not.toHaveBeenCalled();
  });

  it('a failed load is an error for that conversation only', async () => {
    const { store, useCases } = setup({ failMessages: true });
    await useCases.loadConversations();
    await useCases.openConversation('c1');
    expect(store.getState().messagesStatus).toEqual({ c1: 'error' });
  });
});

describe('drafts and search', () => {
  it('drafts are isolated per conversation; unknown ids share the "no conversation" slot', async () => {
    const { store, useCases } = setup();
    await useCases.loadConversations();
    useCases.setDraft('c1', 'для c1');
    useCases.setDraft('c2', 'для c2');
    useCases.setDraft('c9', 'нікому');
    useCases.setDraft(null, 'теж нікому');
    expect(store.getState().drafts).toEqual({ c1: 'для c1', c2: 'для c2', [NO_CONVERSATION]: 'теж нікому' });
    useCases.setDraft('c1', '');
    expect(store.getState().drafts).toEqual({ c2: 'для c2', [NO_CONVERSATION]: 'теж нікому' });
  });

  it('the search text is kept as typed (filtering is a domain rule applied by the view)', () => {
    const { store, useCases } = setup();
    useCases.setSearch(' Марія ');
    expect(store.getState().search).toBe(' Марія ');
  });
});

describe('dispose', () => {
  it('drops results that arrive after the app is gone', async () => {
    const { store, useCases } = setup();
    const conversations = useCases.loadConversations();
    useCases.dispose();
    await conversations;
    expect(store.getState().conversationsStatus).toBe('loading');
    expect(store.getState().conversations).toEqual([]);
  });

  it('drops late messages too', async () => {
    const { store, useCases } = setup();
    await useCases.loadConversations();
    const opening = useCases.openConversation('c2');
    useCases.dispose();
    await opening;
    expect(store.getState().messages).toEqual({});
  });
});
