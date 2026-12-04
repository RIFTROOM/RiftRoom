import type { ReactNode } from 'react';
import type { ChatModuleApi } from '../application/chat-api';
import { ChatContext } from './context';

/** Hands the Chat module instance (created by the composition root) to its views. Creates nothing. */
export function ChatProvider({ value, children }: { value: ChatModuleApi; children: ReactNode }) {
  return <ChatContext value={value}>{children}</ChatContext>;
}
