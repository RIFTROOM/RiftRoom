import { useEffect } from 'react';
import { useStore } from 'zustand';
import { ChatWidget, type ChatConversationItem, type ChatMessageItem, type WorkspacePlacement } from '@riftroom/ui';
import { findConversation, searchConversations, type Conversation } from '../domain/conversation';
import { draftKey, draftOf } from '../domain/draft';
import type { Message } from '../domain/message';
import { chatLabels } from './copy';
import { useChatModule } from './context';

/**
 * Props the Chat surface understands. Structurally the Workspace's DockableSurfaceProps — the Chat
 * does not import the Workspace (rules F2 / F7); the composition root plugs one into the other.
 */
export interface ChatSurfaceProps {
  readonly placement: WorkspacePlacement;
  /** Route parameter: the conversation id from `/chat/:conversationId` (may be unknown or null). */
  readonly param: string | null;
  readonly onOpenInStage: (param?: string | null) => void;
  readonly onReturnToDock?: () => void;
}

/** "Олексій Коваль" → "ОК"; one word → its first letter. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toLocaleUpperCase('uk') ?? '')
    .join('');
}

const toItem = (c: Conversation): ChatConversationItem => ({
  id: c.id,
  title: c.title,
  initials: initialsOf(c.title),
  preview: c.preview,
  timeLabel: c.lastActivityLabel,
  ...(c.unreadCount > 0 ? { unreadCount: c.unreadCount } : {}),
});

const toMessageItem = (m: Message): ChatMessageItem => ({
  id: m.id,
  author: m.authorName,
  initials: m.own ? 'Ви' : initialsOf(m.authorName),
  text: m.text,
  timeLabel: m.sentAtLabel,
  ...(m.own ? { own: true } : {}),
});

/**
 * The Chat wherever the Workspace puts it (Dock or Stage, all three placements). It remounts when it
 * moves (ADR-0006); everything that matters lives outside React: the active conversation is the URL,
 * the list, messages, drafts and search are in the Chat store. Demo data; nothing is sent anywhere.
 */
export function ChatSurface({ placement, param, onOpenInStage, onReturnToDock }: ChatSurfaceProps) {
  const { store, useCases } = useChatModule();
  const conversations = useStore(store, (state) => state.conversations);
  const messagesByConversation = useStore(store, (state) => state.messages);
  const drafts = useStore(store, (state) => state.drafts);
  const search = useStore(store, (state) => state.search);
  const inStage = placement === 'stage';
  const active = inStage ? findConversation(conversations, param) : undefined;

  // The Stage shows a conversation: make sure its messages are loaded (the use case waits for the
  // list on a deep link and caches the messages after the first time).
  useEffect(() => {
    if (inStage && param !== null) void useCases.openConversation(param);
  }, [inStage, param, useCases]);

  const messages = active ? messagesByConversation[active.id] : undefined;
  return (
    <ChatWidget
      placement={placement}
      labels={chatLabels}
      conversations={searchConversations(conversations, search).map(toItem)}
      activeConversationId={active?.id}
      messages={messages?.map(toMessageItem)}
      searchValue={search}
      onSearchChange={useCases.setSearch}
      draft={draftOf(drafts, draftKey(active?.id))}
      onDraftChange={(text) => useCases.setDraft(active?.id ?? null, text)}
      onSelectConversation={(id) => onOpenInStage(id)}
      onExpand={inStage ? undefined : () => onOpenInStage()}
      onCollapse={inStage ? onReturnToDock : undefined}
    />
  );
}
