import type { ChatApiPort } from './application/ports/chat-api.port';
import type { ChatModuleApi } from './application/chat-api';
import { createChatStore } from './application/state/chat-store';
import { createChatUseCases } from './application/use-cases/chat-use-cases';

export interface ChatModuleDeps {
  readonly api: ChatApiPort;
}

export interface ChatModule extends ChatModuleApi {
  /** Drops late results; the module holds no subscriptions or timers. Idempotent. */
  dispose(): void;
}

/**
 * Factory of the Chat module — called once by the composition root (rule F3b), outside React. It
 * receives its adapters as ports and starts loading the conversation list right away.
 */
export function createChatModule({ api }: ChatModuleDeps): ChatModule {
  const store = createChatStore();
  const { dispose, ...useCases } = createChatUseCases({ api, store });
  void useCases.loadConversations();
  return { store, useCases, dispose };
}
