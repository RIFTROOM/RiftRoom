import { useId } from 'react';
import { Headphones, Music } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback } from '../../primitives/avatar';

export type FriendPresence = 'online' | 'away' | 'offline';

/** Presentation DTO: display-ready. */
export interface FriendActivityItem {
  id: string;
  name: string;
  initials: string;
  presence: FriendPresence;
  /** e.g. "Слухає Midnight Echo", "У кімнаті «Нічна кімната» · 6", "Не в мережі". */
  statusLabel: string;
  /** The friend is in a listening room right now. */
  inRoom: boolean;
  listening: boolean;
}

export interface FriendsActivityLabels {
  title: string;
  /** A short honest note about the data, e.g. "Демо-статуси, не в реальному часі". */
  note: string;
  presence: Record<FriendPresence, string>;
  inRoom: string;
  loading: string;
  error: string;
  empty: string;
}

export interface FriendsActivityProps {
  labels: FriendsActivityLabels;
  friends: readonly FriendActivityItem[];
  status?: 'loading' | 'ready' | 'error';
  /**
   * `panel` — a vertical list in the context panel (≥ 70rem); `strip` — a horizontal row above the feed
   * when the panel is not shown (tablet, phone). Same content, adapted to the space.
   */
  variant?: 'panel' | 'strip';
  /** 2 in the context panel (its own section), 3 inside the Home page. */
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * Friends Activity (D-15 context panel): who is around and what they listen to — a compact list, no
 * cards inside cards. Presence is shown as a quiet dot (filled = online, ring = away, none = offline)
 * and always as text for assistive technology; the room indicator is an icon with a name.
 */
export function FriendsActivity({ labels, friends, status = 'ready', variant = 'panel', headingLevel = 2, className }: FriendsActivityProps) {
  const titleId = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const strip = variant === 'strip';
  return (
    <section aria-labelledby={titleId} data-slot="friends-activity" data-variant={variant} className={cn('flex min-w-0 flex-col gap-3', strip ? '[contain:inline-size]' : 'px-2', className)}>
      <div className={cn(strip && 'flex items-baseline gap-2')}>
        <Heading id={titleId} className={cn(strip ? 'shrink-0 text-body font-semibold whitespace-nowrap text-foreground' : 'text-xl font-bold tracking-[-0.03em]')}>
          {labels.title}
        </Heading>
        <p className="min-w-0 truncate text-caption text-muted-foreground">{labels.note}</p>
      </div>
      {status === 'loading' && <p className="text-meta text-muted-foreground">{labels.loading}</p>}
      {status === 'error' && <p className="text-meta text-muted-foreground">{labels.error}</p>}
      {status === 'ready' && friends.length === 0 && <p className="text-meta text-muted-foreground">{labels.empty}</p>}
      {status === 'ready' && friends.length > 0 && (
        // The strip scrolls sideways: focusable so it can be scrolled from the keyboard. `contain:
        // inline-size` above keeps its width from stretching the page (Radix ScrollArea sizes to content).
        <ul
          aria-labelledby={strip ? titleId : undefined}
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll container must be reachable from the keyboard (WCAG 2.1.1, axe scrollable-region-focusable)
          tabIndex={strip ? 0 : undefined}
          className={cn(
            'motion-cascade flex gap-1 [--motion-after:120ms]',
            strip ? '-mx-1 snap-x flex-row gap-2 overflow-x-auto rounded-xl px-1 pb-1 outline-none focus-visible:ring-2 focus-visible:ring-ring' : 'flex-col',
          )}
        >
          {friends.map((friend) => (
            <li
              key={friend.id}
              data-slot="friend"
              data-presence={friend.presence}
              // relative: the sr-only texts inside are absolutely positioned; their containing block
              // must be inside the strip's scroll container, or they widen the page.
              className={cn('relative flex items-center gap-3', strip ? 'w-56 shrink-0 snap-start rounded-lg border border-glass-widget-line bg-surface-1 px-3 py-2' : 'rounded-lg py-1.5')}
            >
              <span className="relative shrink-0">
                <Avatar aria-hidden="true" className={cn('size-10', friend.presence === 'offline' && 'opacity-75')}>
                  <AvatarFallback className="bg-surface-3 text-caption text-foreground">{friend.initials}</AvatarFallback>
                </Avatar>
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute right-0 bottom-0 size-3 rounded-full border-2 border-background',
                    friend.presence === 'online' && 'bg-foreground',
                    friend.presence === 'away' && 'bg-background ring-1 ring-subtle-foreground ring-inset',
                    friend.presence === 'offline' && 'hidden',
                  )}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body text-foreground">
                  {friend.name}
                  <span className="sr-only">, {labels.presence[friend.presence]}</span>
                </span>
                <span className="truncate text-meta text-muted-foreground">{friend.statusLabel}</span>
              </span>
              {friend.inRoom ? (
                <span data-slot="in-room" className="shrink-0">
                  <Headphones aria-hidden="true" className="size-4 text-foreground" strokeWidth={1.75} />
                  <span className="sr-only">{labels.inRoom}</span>
                </span>
              ) : friend.listening ? (
                <Music aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
