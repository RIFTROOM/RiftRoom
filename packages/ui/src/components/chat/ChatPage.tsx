import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { ScrollArea } from '../../primitives/scroll-area';
import { glassPanel, pageTitle } from '../shell/glass';
import { Composer, ConversationList, PersonAvatar, SearchField, type ChatConversationItem, type ChatMessageItem, type ChatLabels } from './ChatParts';

export type ChatLoadStatus = 'loading' | 'ready' | 'error';

export interface ChatPageLabels extends ChatLabels {
  /** Back from a conversation to the list on a narrow page, e.g. "До розмов". */
  back: string;
  loadingConversations: string;
  conversationsError: string;
  loadingMessages: string;
  messagesError: string;
  retry: string;
  /** The conversation in the URL does not exist. */
  conversationNotFound: string;
  /** Sending is not wired yet (no Chat backend): the reason, appended to the send button's name. */
  sendUnavailable: string;
  /** Shown under the composer while sending is unavailable. */
  sendUnavailableNote: string;
}

export interface ChatPageProps {
  labels: ChatPageLabels;
  conversations: readonly ChatConversationItem[];
  conversationsStatus?: ChatLoadStatus;
  onRetryConversations?: () => void;
  /** The conversation in the URL, if it exists. */
  activeConversationId?: string;
  /** The URL names a conversation that does not exist (shows "not found" instead of the list hint). */
  conversationMissing?: boolean;
  activeConversationSubtitle?: string;
  messages?: readonly ChatMessageItem[];
  messagesStatus?: ChatLoadStatus;
  onRetryMessages?: () => void;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  onSelectConversation?: (id: string) => void;
  /** Narrow page: from the conversation back to the list (`/chat`). */
  onBack?: () => void;
  /** Leave the Chat section (back to the page that was open). */
  onClose?: () => void;
  draft?: string;
  onDraftChange?: (value: string) => void;
  /** Without it sending is shown as unavailable — never a fake "sent". */
  onSend?: (text: string) => void;
  className?: string;
}

function Status({ children, role, action }: { children: ReactNode; role?: 'alert'; action?: ReactNode }) {
  return (
    <div role={role} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 py-10 text-center text-body text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}

function Retry({ label, onClick }: { label: string; onClick?: () => void }) {
  return onClick ? (
    <Button variant="outline" size="sm" onClick={onClick}>
      {label}
    </Button>
  ) : null;
}

/**
 * The Chat section (D-18). Wide (≥ 48rem of the page): two panels side by side — conversations (title, search, list) and
 * the open conversation (header, messages, composer), each scrolling on its own. Narrow: one at a time — the list, or the
 * conversation with a "back" control; never both squeezed side by side.
 *
 * Presentational: data and callbacks only. Scroll areas are named ("Розмови", "Повідомлення") so the
 * Workspace can restore their offsets; the page title is the first h2 (focus after a move).
 */
export function ChatPage({
  labels,
  conversations,
  conversationsStatus = 'ready',
  onRetryConversations,
  activeConversationId,
  conversationMissing = false,
  activeConversationSubtitle,
  messages = [],
  messagesStatus = 'ready',
  onRetryMessages,
  searchValue,
  onSearchChange,
  onSelectConversation,
  onBack,
  onClose,
  draft,
  onDraftChange,
  onSend,
  className,
}: ChatPageProps) {
  const titleId = useId();
  const listTitleId = useId();
  const threadTitleId = useId();
  const searchId = useId();
  const active = conversations.find((conversation) => conversation.id === activeConversationId);
  // On a narrow page the conversation replaces the list while one is open (or missing).
  const showsThread = Boolean(activeConversationId) || conversationMissing;

  // Focus never falls to <body>: on a narrow page the control the user pressed disappears with the
  // list (or the conversation), so focus moves to what replaced it — the conversation's heading, or
  // back on the conversation in the list. When the pressed control is still visible (wide page),
  // focus stays where the user is.
  const pressed = useRef<{ element: HTMLElement | null; from?: string } | null>(null);
  const threadHeading = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const request = pressed.current;
    if (!request) return;
    const { element } = request;
    if (element?.isConnected && (element.checkVisibility?.() ?? true)) {
      pressed.current = null;
      return;
    }
    let target: HTMLElement | null | undefined;
    if (showsThread) target = threadHeading.current;
    else {
      const list = listRef.current;
      target = (request.from && list?.querySelector<HTMLElement>(`[data-conversation-id="${CSS.escape(request.from)}"]`)) || list?.querySelector<HTMLElement>('input');
    }
    if (!target) return;
    pressed.current = null;
    target.focus({ preventScroll: true });
  }, [showsThread]);
  // Event handlers (they record what was pressed, then ask the app to navigate).
  function select(id: string) {
    pressed.current = { element: document.activeElement as HTMLElement | null };
    onSelectConversation?.(id);
  }
  function back() {
    pressed.current = { element: document.activeElement as HTMLElement | null, ...(activeConversationId ? { from: activeConversationId } : {}) };
    onBack?.();
  }

  let list: ReactNode;
  if (conversationsStatus === 'loading') list = <Status>{labels.loadingConversations}</Status>;
  else if (conversationsStatus === 'error')
    list = (
      <Status role="alert" action={<Retry label={labels.retry} onClick={onRetryConversations} />}>
        {labels.conversationsError}
      </Status>
    );
  else
    list = (
      <ConversationList conversations={conversations} activeId={activeConversationId} labels={labels} onSelect={onSelectConversation ? select : undefined} roomy={false} fade={false} />
    );

  let thread: ReactNode;
  if (!active) {
    thread = <Status>{conversationMissing && conversationsStatus === 'ready' ? labels.conversationNotFound : labels.selectConversation}</Status>;
  } else {
    let log: ReactNode;
    if (messagesStatus === 'loading' && messages.length === 0) log = <Status>{labels.loadingMessages}</Status>;
    else if (messagesStatus === 'error')
      log = (
        <Status role="alert" action={<Retry label={labels.retry} onClick={onRetryMessages} />}>
          {labels.messagesError}
        </Status>
      );
    else if (messages.length === 0) log = <Status>{labels.noMessages}</Status>;
    else
      log = (
        <ScrollArea className="min-h-0 flex-1">
          <div role="log" aria-label={labels.messages}>
            {/* relative: the sr-only author names are absolutely positioned — their containing block must be
                inside the scroll viewport, or they escape it and stretch the page (Stage 4.7). */}
            <ol className="motion-cascade relative mx-auto flex max-w-[52rem] flex-col gap-4 px-4 py-6 @3xl/chat:px-6">
              {messages.map((message) => (
                <li key={message.id} className={cn('flex min-w-0 items-end gap-3', message.own && 'flex-row-reverse')}>
                  {!message.own && <PersonAvatar name={message.author} initials={message.initials} url={message.avatarUrl} className="size-8" />}
                  <div className={cn('flex max-w-[75%] min-w-0 flex-col gap-1', message.own && 'items-end')}>
                    <p className={cn('rounded-2xl px-4 py-2.5 text-chat break-words whitespace-pre-wrap', message.own ? 'rounded-br-md bg-surface-3' : 'rounded-bl-md bg-surface-2')}>
                      <span className="sr-only">{message.author}: </span>
                      {message.text}
                    </p>
                    <span className="px-1 text-caption text-muted-foreground tabular-nums">{message.timeLabel}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </ScrollArea>
      );
    thread = (
      <>
        {log}
        <div className="px-3 pt-2 pb-3 @3xl/chat:px-4">
          <div className="mx-auto max-w-[52rem]">
            <Composer
              labels={labels}
              draft={draft}
              onDraftChange={onDraftChange}
              onSend={onSend}
              sendUnavailable={{ label: labels.sendUnavailable, note: labels.sendUnavailableNote }}
            />
          </div>
        </div>
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      data-slot="chat-page"
      data-view={showsThread ? 'conversation' : 'list'}
      // Reflow (Stage 4.7): the columns never get shorter than 20rem — at 200% text, on a 320×640 phone
      // or above a software keyboard the fixed parts (title, conversation header, composer) used to
      // squeeze the messages to 0px. When the page is shorter than that, the page itself scrolls.
      // A scroll container clips both axes: `-mx-2 px-2` keeps room for the list's hover bleed and the
      // focus rings at the edges without changing the content (and container) width.
      className={cn('@container/chat -mx-2 flex h-full min-h-0 min-w-0 flex-col overflow-y-auto px-2', className)}
    >
      <div data-slot="page-header" className="motion-rise flex min-w-0 items-center justify-between gap-3 pt-1 pb-4">
        <h2 id={titleId} className={cn('min-w-0 truncate outline-none', pageTitle)}>
          {labels.title}
        </h2>
        {onClose && (
          <Button variant="ghost" size="icon-lg" aria-label={labels.collapse} title={labels.collapse} onClick={onClose} className="shrink-0 text-muted-foreground">
            <X aria-hidden="true" strokeWidth={1.5} />
          </Button>
        )}
      </div>

      <div className="motion-cascade flex min-h-80 flex-1 gap-3.5 pb-px [--motion-after:40ms]">
        {/* Conversations: the whole width when narrow and nothing is open; a 20rem column when wide. */}
        <section
          ref={listRef}
          aria-labelledby={listTitleId}
          data-slot="chat-conversations"
          className={cn(glassPanel, 'min-h-0 w-full min-w-0 flex-col gap-3 p-4 pb-0 @3xl/chat:flex @3xl/chat:w-76 @3xl/chat:shrink-0', showsThread ? 'hidden' : 'flex')}
        >
          <h3 id={listTitleId} className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">
            {labels.conversations}
          </h3>
          <SearchField id={searchId} placeholder={labels.searchPlaceholder} value={searchValue} onChange={onSearchChange} />
          {list}
        </section>

        {/* The open conversation. */}
        <section
          aria-labelledby={active ? threadTitleId : undefined}
          aria-label={active ? undefined : labels.messages}
          data-slot="chat-thread"
          className={cn(glassPanel, 'min-h-0 min-w-0 flex-1 flex-col overflow-hidden @3xl/chat:flex', showsThread ? 'flex' : 'hidden')}
        >
          {(active || showsThread) && (
            <div className="flex min-h-16 min-w-0 items-center gap-3 border-b px-4 py-3 @3xl/chat:px-6">
              {onBack && (
                <Button variant="ghost" size="icon-lg" aria-label={labels.back} onClick={back} className="-ml-2 shrink-0 @3xl/chat:hidden">
                  <ChevronLeft aria-hidden="true" strokeWidth={1.5} />
                </Button>
              )}
              {active && (
                <>
                  <PersonAvatar name={active.title} initials={active.initials} url={active.avatarUrl} className="size-10" />
                  <div className="min-w-0">
                    <h3 ref={threadHeading} id={threadTitleId} tabIndex={-1} className="truncate text-lead font-medium outline-none">
                      {active.title}
                    </h3>
                    {activeConversationSubtitle && <p className="truncate text-meta text-muted-foreground">{activeConversationSubtitle}</p>}
                  </div>
                </>
              )}
            </div>
          )}
          {thread}
        </section>
      </div>
    </section>
  );
}
