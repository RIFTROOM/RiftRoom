import { useEffect } from 'react';
import { useStore } from 'zustand';
import { ChatPage, ChatWidget, type ChatConversationItem, type ChatLoadStatus, type ChatMessageItem, type WorkspacePlacement } from '@riftroom/ui';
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

/** Not loaded yet ("idle") reads as loading — the module starts loading at once. */
const toStatus = (status: 'idle' | 'loading' | 'ready' | 'error' | undefined): ChatLoadStatus =>
  status === 'ready' || status === 'error' ? status : 'loading';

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
  const conversationsStatus = useStore(store, (state) => state.conversationsStatus);
  const messagesStatus = useStore(store, (state) => state.messagesStatus);
  const inStage = placement === 'stage';
  const active = inStage ? findConversation(conversations, param) : undefined;

  // The Stage shows a conversation: make sure its messages are loaded (the use case waits for the
  // list on a deep link and caches the messages after the first time).
  useEffect(() => {
    if (inStage && param !== null) void useCases.openConversation(param);
  }, [inStage, param, useCases]);

  const messages = active ? messagesByConversation[active.id] : undefined;
  const conversationItems = searchConversations(conversations, search).map(toItem);

  if (inStage) {
    // The Chat section (D-15): the full page — list and conversation side by side when wide, one at a
    // time when narrow. Sending is not wired (no Chat backend): the page says so; drafts still work.
    return (
      <ChatPage
        labels={chatLabels}
        conversations={conversationItems}
        conversationsStatus={toStatus(conversationsStatus)}
        onRetryConversations={() => void useCases.loadConversations()}
        activeConversationId={active?.id}
        conversationMissing={param !== null && !active}
        messages={messages?.map(toMessageItem)}
        messagesStatus={active ? toStatus(messagesStatus[active.id]) : 'ready'}
        onRetryMessages={() => void useCases.openConversation(param)}
        searchValue={search}
        onSearchChange={useCases.setSearch}
        onSelectConversation={(id) => onOpenInStage(id)}
        onBack={() => onOpenInStage(null)}
        onClose={onReturnToDock}
        draft={draftOf(drafts, draftKey(active?.id))}
        onDraftChange={(text) => useCases.setDraft(active?.id ?? null, text)}
      />
    );
  }

  return (
    <ChatWidget
      placement={placement}
      labels={chatLabels}
      conversations={conversationItems}
      activeConversationId={active?.id}
      messages={messages?.map(toMessageItem)}
      searchValue={search}
      onSearchChange={useCases.setSearch}
      draft={draftOf(drafts, draftKey(active?.id))}
      onDraftChange={(text) => useCases.setDraft(active?.id ?? null, text)}
      onSelectConversation={(id) => onOpenInStage(id)}
      onExpand={() => onOpenInStage()}
    />
  );
}
