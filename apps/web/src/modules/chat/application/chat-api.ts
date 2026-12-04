import type { ChatStore } from './state/chat-store';
import type { ChatUseCases } from './use-cases/chat-use-cases';

/** What the rest of the app (presentation, providers) may use from the Chat module. */
export interface ChatModuleApi {
  readonly store: ChatStore;
  readonly useCases: Omit<ChatUseCases, 'dispose'>;
}
