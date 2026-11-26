import { findConversation, type Conversation } from '../../domain/conversation';
import { draftKey, withDraft } from '../../domain/draft';
import type { ChatApiPort } from '../ports/chat-api.port';
import type { ChatStore } from '../state/chat-store';

export interface ChatUseCaseDeps {
  readonly api: ChatApiPort;
  readonly store: ChatStore;
}

/**
 * Chat use cases. They talk to the ChatApiPort and the store only — no React, no router, no Workspace.
 * Results that arrive after `dispose()` are dropped (the app is gone).
 */
export function createChatUseCases({ api, store }: ChatUseCaseDeps) {
  let disposed = false;

  let listing: Promise<void> | undefined;

  /** Loads the conversation list: once; concurrent calls share the request; again only after an error. */
  function loadConversations(): Promise<void> {
    if (store.getState().conversationsStatus === 'ready') return Promise.resolve();
    listing ??= (async () => {
      store.setState({ conversationsStatus: 'loading' });
      try {
        const conversations = await api.listConversations();
        if (!disposed) store.setState({ conversations, conversationsStatus: 'ready' });
      } catch {
        if (!disposed) store.setState({ conversationsStatus: 'error' });
      } finally {
        listing = undefined;
      }
    })();
    return listing;
  }

  /**
   * The Workspace opened a conversation (route parameter, may be null or unknown): returns it and
   * makes sure its messages are loaded (cached afterwards — reopening is instant). A deep link can
   * arrive before the list: it waits for the list first.
   */
  async function openConversation(rawId: string | null): Promise<Conversation | undefined> {
    if (store.getState().conversationsStatus !== 'ready') await loadConversations();
    if (disposed) return undefined;
    const conversation = findConversation(store.getState().conversations, rawId);
    if (!conversation) return undefined;
    const status = store.getState().messagesStatus[conversation.id];
    if (status === 'loading' || status === 'ready') return conversation;
    store.setState((state) => ({ messagesStatus: { ...state.messagesStatus, [conversation.id]: 'loading' } }));
    try {
      const messages = await api.listMessages(conversation.id);
      if (!disposed) {
        store.setState((state) => ({
          messages: { ...state.messages, [conversation.id]: messages },
          messagesStatus: { ...state.messagesStatus, [conversation.id]: 'ready' },
        }));
      }
    } catch {
      if (!disposed) store.setState((state) => ({ messagesStatus: { ...state.messagesStatus, [conversation.id]: 'error' } }));
    }
    return conversation;
  }

  /** Unsent text of a conversation (or of the composer without one); isolated per conversation. */
  function setDraft(rawConversationId: string | null, text: string): void {
    const conversation = findConversation(store.getState().conversations, rawConversationId);
    store.setState((state) => ({ drafts: withDraft(state.drafts, draftKey(conversation?.id), text) }));
  }

  function setSearch(text: string): void {
    store.setState({ search: text });
  }

  function dispose(): void {
    disposed = true;
  }

  return { loadConversations, openConversation, setDraft, setSearch, dispose };
}

export type ChatUseCases = ReturnType<typeof createChatUseCases>;
