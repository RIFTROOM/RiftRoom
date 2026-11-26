import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Conversation } from '../../domain/conversation';
import type { Drafts } from '../../domain/draft';
import type { ConversationId } from '../../domain/ids';
import type { Message } from '../../domain/message';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Application state of the Chat, outside React (zustand/vanilla — rule L4; ADR-0006). It survives
 * the Chat surface remounting when it moves between the Dock and the Stage. The ACTIVE conversation
 * is not here: it is the URL (`/chat/:conversationId`), owned by the Workspace.
 */
export interface ChatState {
  readonly conversations: readonly Conversation[];
  readonly conversationsStatus: LoadStatus;
  readonly messages: Readonly<Partial<Record<ConversationId, readonly Message[]>>>;
  readonly messagesStatus: Readonly<Partial<Record<ConversationId, LoadStatus>>>;
  readonly drafts: Drafts;
  readonly search: string;
}

export type ChatStore = StoreApi<ChatState>;

export function createChatStore(): ChatStore {
  return createStore<ChatState>(() => ({
    conversations: [],
    conversationsStatus: 'idle',
    messages: {},
    messagesStatus: {},
    drafts: {},
    search: '',
  }));
}
