// Public API of the Chat module (PROJECT_STRUCTURE §2.1). The factory (chat.module.ts) and the
// adapters (infrastructure/**) are wired by the composition root alone (rules F3b, F9).
export type { Conversation } from './domain/conversation';
export type { ConversationId, MessageId } from './domain/ids';
export type { Message } from './domain/message';
export type { ChatApiPort } from './application/ports/chat-api.port';
export type { ChatModuleApi } from './application/chat-api';
export type { ChatState } from './application/state/chat-store';
export type { ChatSurfaceProps } from './presentation/ChatSurface';
export { ChatProvider } from './presentation/ChatProvider';

/** The surface is a lazy chunk, loaded together with the Workspace view. */
export const loadChatSurface = () => import('./presentation/ChatSurface');
