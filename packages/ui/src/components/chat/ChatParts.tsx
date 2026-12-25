import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Search, SendHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../primitives/avatar';
import { Badge } from '../../primitives/badge';
import { Button } from '../../primitives/button';
import { ScrollArea } from '../../primitives/scroll-area';
import { Textarea } from '../../primitives/textarea';

/** Presentation DTO (not a transport contract): everything is already formatted for display. */
export interface ChatConversationItem {
  id: string;
  title: string;
  initials: string;
  avatarUrl?: string;
  /** Last message, plain text. */
  preview: string;
  /** Already formatted: "14:27", "Вчора". */
  timeLabel: string;
  unreadCount?: number;
}

export interface ChatMessageItem {
  id: string;
  author: string;
  initials: string;
  avatarUrl?: string;
  text: string;
  timeLabel: string;
  /** Sent by the current user. */
  own?: boolean;
}

export interface ChatLabels {
  title: string;
  collapse: string;
  searchPlaceholder: string;
  conversations: string;
  noConversations: string;
  selectConversation: string;
  noMessages: string;
  messages: string;
  composer: string;
  composerPlaceholder: string;
  send: string;
  unread: (count: number) => string;
}

export function PersonAvatar({ name, initials, url, className }: { name: string; initials: string; url?: string; className?: string }) {
  return (
    <Avatar className={cn('size-11', className)}>
      {url && <AvatarImage src={url} alt={name} />}
      <AvatarFallback className="bg-surface-3 text-meta text-foreground">{initials}</AvatarFallback>
    </Avatar>
  );
}

export function SearchField({ id, placeholder, value, onChange }: { id: string; placeholder: string; value?: string; onChange?: (v: string) => void }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-3 rounded-full border bg-surface-2 px-4 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
      <Search aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        // The whole 44px pill is the tap target (Stage 4.7): the field fills its height.
        className="h-full w-full min-w-0 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

export function ConversationList({
  conversations,
  activeId,
  labels,
  onSelect,
  roomy,
  fade,
}: {
  conversations: readonly ChatConversationItem[];
  activeId?: string;
  labels: ChatLabels;
  onSelect?: (id: string) => void;
  roomy: boolean;
  /** Soft fade at the bottom edge in the Dock, so a cut-off row reads as "more below". */
  fade: boolean;
}) {
  if (conversations.length === 0) {
    return <p className="px-1 py-6 text-center text-body text-muted-foreground">{labels.noConversations}</p>;
  }
  return (
    <ScrollArea className={cn('-mx-2 min-h-0 flex-1', fade && 'mask-b-from-90%')}>
      {/* relative: keeps the sr-only unread counts inside the scroll viewport (see ChatPage). */}
      <ul aria-label={labels.conversations} className="motion-cascade relative flex [--motion-after:90ms] flex-col gap-0.5 px-2">
        {conversations.map((conversation) => {
          const active = conversation.id === activeId;
          const unread = conversation.unreadCount ?? 0;
          return (
            <li key={conversation.id}>
              <button
                type="button"
                aria-current={active ? 'true' : undefined}
                data-conversation-id={conversation.id}
                onClick={() => onSelect?.(conversation.id)}
                className="flex w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors duration-150 outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-surface-3"
              >
                <PersonAvatar name={conversation.title} initials={conversation.initials} url={conversation.avatarUrl} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-chat font-medium">{conversation.title}</span>
                  <span className={cn('text-body text-muted-foreground', roomy ? 'line-clamp-2' : 'truncate')}>
                    {conversation.preview}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5 self-start pt-0.5">
                  <span className="text-caption text-muted-foreground tabular-nums">{conversation.timeLabel}</span>
                  {unread > 0 && (
                    <Badge variant="count">
                      <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
                      <span className="sr-only">{labels.unread(unread)}</span>
                    </Badge>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </ScrollArea>
  );
}

/**
 * The message composer. Without `onSend` sending is not available (no Chat backend yet): the button is
 * disabled and says so, and `sendUnavailable` explains it under the field — the draft still works.
 */
export function Composer({
  labels,
  draft,
  onDraftChange,
  onSend,
  sendUnavailable,
}: {
  labels: ChatLabels;
  /** Controlled draft; without it the composer keeps its own local state. */
  draft?: string;
  onDraftChange?: (value: string) => void;
  onSend?: (text: string) => void;
  sendUnavailable?: { label: string; note: string };
}) {
  const id = useId();
  const noteId = useId();
  const [localDraft, setLocalDraft] = useState('');
  const value = draft ?? localDraft;
  const setValue = (next: string) => (onDraftChange ? onDraftChange(next) : setLocalDraft(next));
  const canSend = value.trim().length > 0 && Boolean(onSend);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    onSend?.(value.trim());
    if (draft === undefined) setLocalDraft('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  const unavailable = !onSend && sendUnavailable;
  return (
    <div className="flex shrink-0 flex-col gap-1.5">
      <form onSubmit={submit} className="flex items-end gap-2 rounded-xl border bg-surface-2 p-2 focus-within:border-border-strong">
        <label htmlFor={id} className="sr-only">
          {labels.composer}
        </label>
        <Textarea
          id={id}
          rows={1}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={labels.composerPlaceholder}
          aria-describedby={unavailable ? noteId : undefined}
          className="max-h-40 min-h-10 flex-1 resize-none border-0 bg-transparent text-chat focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent"
        />
        <Button
          type="submit"
          size="icon-lg"
          aria-label={unavailable ? `${labels.send} — ${unavailable.label}` : labels.send}
          title={unavailable ? unavailable.label : undefined}
          disabled={!canSend}
          className="shrink-0 rounded-lg"
        >
          <SendHorizontal aria-hidden="true" strokeWidth={1.5} />
        </Button>
      </form>
      {unavailable && (
        <p id={noteId} className="px-1 text-caption text-muted-foreground">
          {unavailable.note}
        </p>
      )}
    </div>
  );
}
