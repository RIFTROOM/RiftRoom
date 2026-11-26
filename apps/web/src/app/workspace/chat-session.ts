import { createStore, type StoreApi } from 'zustand/vanilla';

/*
 * UI session of the (demo) Chat — the state that must survive Chat moving between the Dock and the
 * Stage, which remounts the widget (ADR-0006): unsent drafts per conversation and the search text.
 * Outside React (zustand/vanilla), one per app. The active conversation is NOT here — it is the URL.
 * Becomes the Chat module's application store in Stage 4.3.
 */
export interface ChatSessionState {
  /** Unsent text per conversation id (`''` = no conversation selected). */
  readonly drafts: Readonly<Record<string, string>>;
  readonly search: string;
}

export type ChatSession = StoreApi<ChatSessionState> & {
  setDraft(conversationId: string, text: string): void;
  setSearch(text: string): void;
};

export function createChatSession(): ChatSession {
  const store = createStore<ChatSessionState>(() => ({ drafts: {}, search: '' }));
  return Object.assign(store, {
    setDraft(conversationId: string, text: string) {
      store.setState((state) => ({ drafts: { ...state.drafts, [conversationId]: text } }));
    },
    setSearch(text: string) {
      store.setState({ search: text });
    },
  });
}
