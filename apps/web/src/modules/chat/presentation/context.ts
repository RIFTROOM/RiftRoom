import { createContext, use } from 'react';
import type { ChatModuleApi } from '../application/chat-api';

export const ChatContext = createContext<ChatModuleApi | null>(null);

export function useChatModule(): ChatModuleApi {
  const value = use(ChatContext);
  if (!value) throw new Error('RIFTROOM: the Chat is rendered outside <ChatProvider>.');
  return value;
}
