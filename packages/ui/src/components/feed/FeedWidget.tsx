import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Ellipsis, EyeOff, Headphones, Link2, MessageCircle, Music, Play, Share2, Sparkles, Trash2, TriangleAlert, Users } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../primitives/dropdown-menu';
import { ScrollArea } from '../../primitives/scroll-area';
import { TrackCover } from '../music/TrackCover';
import { glassPanel, pageTitle } from '../shell/glass';
import { LikeHeart } from '../shell/icons';

/** Presentation DTOs (not transport contracts): everything is already formatted for display. */
export type FeedAttachmentItem =
  | { kind: 'track'; title: string; artist: string; coverUrl?: string; /** "" when unknown. */ durationLabel: string }
  | { kind: 'image'; alt: string; /** Seed of the monochrome demo illustration (no image files). */ seed: number }
  | { kind: 'recommendation'; title: string; artist: string; coverUrl?: string; note: string }
  | {
      kind: 'listening-session';
      roomName: string;
      hostName: string;
      /** Already formatted: "6 учасників". */
      participantsLabel: string;
      track?: { title: string; artist: string; coverUrl?: string };
    };

export interface FeedPostItem {
  id: string;
  authorName: string;
  authorHandle: string;
  initials: string;
  /** Machine-readable time for <time dateTime>. */
  publishedAt: string;
  /** Already formatted: "2 години тому". */
  publishedLabel: string;
  text?: string;
  attachment?: FeedAttachmentItem;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  /** Published on this device only (kept in memory until reload, never sent anywhere). */
  local?: boolean;
  /** Hidden by the viewer: a short stub with "undo" stays in its place. */
  hidden?: boolean;
}

export interface FeedPostMenuLabels {
  /** Name of the menu button, e.g. "Дії з постом Марія Коваль". */
  open: (authorName: string) => string;
  hide: string;
  delete: string;
  copyLink: string;
  report: string;
}

export interface FeedWidgetLabels {
  /** Page title, e.g. "Головна". */
  title: string;
  /** One line under the title. */
  subtitle: string;
  /** Accessible name of the list of posts, e.g. "Стрічка". */
  posts: string;
  loading: string;
  error: string;
  retry: string;
  empty: string;
  track: string;
  recommendation: string;
  like: (count: number) => string;
  comments: (count: number) => string;
  share: string;
  /** Appended to the name of actions that are not available yet, e.g. "незабаром". */
  unavailable: string;
  /** Badge of a post published on this device, e.g. "лише на цьому пристрої". */
  local: string;
  /** Label of the "listen" action on a track or a recommendation, e.g. "Слухати". */
  listen: (title: string) => string;
  listeningSession: string;
  /** e.g. "Ведучий: Ірина". */
  host: (name: string) => string;
  /** e.g. "Переглянути кімнату". */
  openRoom: string;
  menu: FeedPostMenuLabels;
  /** Stub text of a hidden post, e.g. "Пост приховано". */
  hiddenNotice: string;
  undoHide: string;
  /** Polite announcements after an action. */
  announcements: { hidden: string; restored: string; deleted: string };
}

export interface FeedWidgetProps {
  labels: FeedWidgetLabels;
  posts: readonly FeedPostItem[];
  status?: 'loading' | 'ready' | 'error';
  onRetry?: () => void;
  onToggleLike?: (id: string) => void;
  onHide?: (id: string) => void;
  onUndoHide?: (id: string) => void;
  /** Offered only for the viewer's own local posts. */
  onDelete?: (id: string) => void;
  /** The composer, rendered between the page header and the posts. */
  composer?: ReactNode;
  /** Secondary content between the composer and the posts (e.g. Friends Activity when the context panel is hidden). */
  aside?: ReactNode;
  className?: string;
}

/** A monochrome abstract illustration (inline SVG — the demo has no image files). */
function DemoImage({ alt, seed }: { alt: string; seed: number }) {
  const gradient = useId();
  const cx = 0.18 + ((seed * 37) % 64) / 100;
  const cy = 0.12 + ((seed * 53) % 70) / 100;
  return (
    <svg role="img" aria-label={alt} viewBox="0 0 160 90" preserveAspectRatio="none" className="aspect-[16/9] w-full overflow-hidden rounded-lg bg-surface-2">
      <defs>
        <radialGradient id={gradient} cx={cx} cy={cy} r="0.7">
          <stop offset="0" className="[stop-color:var(--foreground)]" stopOpacity={0.26} />
          <stop offset="1" className="[stop-color:var(--foreground)]" stopOpacity={0} />
        </radialGradient>
      </defs>
      <rect width="160" height="90" className="fill-surface-3" fillOpacity={0.5} />
      <rect width="160" height="90" fill={`url(#${gradient})`} />
    </svg>
  );
}

function UnavailableAction({ label, unavailable, icon, children }: { label: string; unavailable: string; icon: ReactNode; children?: ReactNode }) {
  // Not wired yet: disabled and named so ("— незабаром"), never a fake success.
  return (
    // With visible text the name comes from it; an icon-only button gets an aria-label. A text button may
    // wrap (Stage 4.7): on a 320px phone "Переглянути кімнату · незабаром" spilled out of the card.
    <Button
      variant="ghost"
      size={children ? 'sm' : 'icon-sm'}
      disabled
      aria-label={children ? undefined : `${label} — ${unavailable}`}
      title={unavailable}
      className={cn('shrink-0 text-muted-foreground', children ? 'h-auto min-h-8 max-w-full flex-wrap justify-start py-1.5 text-left whitespace-normal' : undefined)}
    >
      {icon}
      {children}
    </Button>
  );
}

function Attachment({ attachment, labels }: { attachment: FeedAttachmentItem; labels: FeedWidgetLabels }) {
  if (attachment.kind === 'image') return <DemoImage alt={attachment.alt} seed={attachment.seed} />;
  if (attachment.kind === 'listening-session') {
    return (
      <div data-slot="listening-session" className="flex flex-col gap-3 rounded-lg bg-surface-2 p-3">
        <div className="flex items-center gap-4">
          {attachment.track?.coverUrl ? (
            <TrackCover track={{ id: attachment.track.title, coverUrl: attachment.track.coverUrl }} className="size-16 rounded-md" />
          ) : (
            <div aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-md bg-surface-3 text-foreground">
              <Headphones className="size-5" strokeWidth={1.5} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-caption text-muted-foreground">{labels.listeningSession}</p>
            <p className="truncate text-body font-medium text-foreground">{attachment.roomName}</p>
            <p className="truncate text-meta text-muted-foreground">
              {labels.host(attachment.hostName)} · <Users aria-hidden="true" className="inline size-3.5 align-[-0.125em]" strokeWidth={1.5} /> {attachment.participantsLabel}
            </p>
          </div>
        </div>
        {attachment.track && (
          <p className="flex min-w-0 items-center gap-2 text-meta">
            <Music aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <span className="truncate">
              <span className="text-foreground">{attachment.track.title}</span> <span className="text-muted-foreground">· {attachment.track.artist}</span>
            </span>
          </p>
        )}
        <div>
          <UnavailableAction label={labels.openRoom} unavailable={labels.unavailable} icon={<Headphones aria-hidden="true" strokeWidth={1.5} />}>
            <span>{labels.openRoom}</span>
            <span className="text-subtle-foreground">· {labels.unavailable}</span>
          </UnavailableAction>
        </div>
      </div>
    );
  }
  const recommended = attachment.kind === 'recommendation';
  const Icon = recommended ? Sparkles : Music;
  return (
    <div className="flex items-center gap-4 rounded-lg bg-surface-2 p-3">
      {attachment.coverUrl ? (
        <TrackCover track={{ id: attachment.title, coverUrl: attachment.coverUrl }} className="size-16 rounded-md" />
      ) : (
        <div aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-md bg-surface-3 text-muted-foreground">
          <Icon className="size-5" strokeWidth={1.5} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-caption text-muted-foreground">{recommended ? labels.recommendation : labels.track}</p>
        <p className="truncate text-body font-medium text-foreground">{attachment.title}</p>
        <p className="truncate text-meta text-muted-foreground">{attachment.artist}</p>
        {recommended && <p className="mt-1 text-meta text-muted-foreground">{attachment.note}</p>}
      </div>
      {attachment.kind === 'track' && attachment.durationLabel && <span className="shrink-0 text-meta text-muted-foreground tabular-nums">{attachment.durationLabel}</span>}
      <UnavailableAction label={labels.listen(attachment.title)} unavailable={labels.unavailable} icon={<Play aria-hidden="true" strokeWidth={1.5} />} />
    </div>
  );
}

type FocusTarget = 'menu' | 'undo';

function PostMenu({ post, labels, onHide, onDelete, triggerRef }: { post: FeedPostItem; labels: FeedWidgetLabels; onHide?: () => void; onDelete?: () => void; triggerRef: React.Ref<HTMLButtonElement> }) {
  // Hide / delete replace the card, so the trigger is gone: the feed moves focus itself.
  const moved = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* Nothing it could do without handlers (only "soon" items) → disabled, like every other action. */}
        <Button ref={triggerRef} variant="ghost" size="icon-sm" disabled={!onHide && !(post.local && onDelete)} aria-label={labels.menu.open(post.authorName)} className="ml-auto shrink-0 text-muted-foreground hover:text-foreground">
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56" onCloseAutoFocus={(event) => moved.current && event.preventDefault()}>
        <DropdownMenuItem
          disabled={!onHide}
          onSelect={() => {
            moved.current = true;
            onHide?.();
          }}
        >
          <EyeOff aria-hidden="true" />
          {labels.menu.hide}
        </DropdownMenuItem>
        {post.local && onDelete && (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              moved.current = true;
              onDelete();
            }}
          >
            <Trash2 aria-hidden="true" />
            {labels.menu.delete}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {/* The visible "незабаром" note is part of the name (no aria-label, so the name matches the text). */}
        <DropdownMenuItem disabled>
          <Link2 aria-hidden="true" />
          {labels.menu.copyLink}{' '}
          <span className="ml-auto text-caption text-subtle-foreground">{labels.unavailable}</span>
        </DropdownMenuItem>
        <DropdownMenuItem disabled>
          <TriangleAlert aria-hidden="true" />
          {labels.menu.report}{' '}
          <span className="ml-auto text-caption text-subtle-foreground">{labels.unavailable}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface PostCardProps {
  post: FeedPostItem;
  index: number;
  total: number;
  labels: FeedWidgetLabels;
  focus: FocusTarget | null;
  onFocused: () => void;
  onToggleLike?: (id: string) => void;
  onHide?: (id: string) => void;
  onUndoHide?: (id: string) => void;
  onDelete?: (id: string) => void;
}

function PostCard({ post, index, total, labels, focus, onFocused, onToggleLike, onHide, onUndoHide, onDelete }: PostCardProps) {
  const titleId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focus) return;
    (focus === 'undo' ? undoRef : menuRef).current?.focus();
    onFocused();
  }, [focus, onFocused]);

  if (post.hidden) {
    return (
      <article aria-labelledby={titleId} aria-posinset={index + 1} aria-setsize={total} data-slot="feed-post" data-hidden="" className={cn(glassPanel, 'flex items-center gap-3 px-5 py-3')}>
        <h3 id={titleId} className="min-w-0 flex-1 truncate text-meta font-normal text-muted-foreground">
          {labels.hiddenNotice}
          <span className="sr-only"> · {post.authorName}</span>
        </h3>
        <Button ref={undoRef} variant="ghost" size="sm" disabled={!onUndoHide} onClick={onUndoHide && (() => onUndoHide(post.id))}>
          {labels.undoHide}
        </Button>
      </article>
    );
  }

  const action = 'gap-1.5 px-2 text-muted-foreground hover:text-foreground aria-pressed:text-foreground';
  return (
    <article aria-labelledby={titleId} aria-posinset={index + 1} aria-setsize={total} data-slot="feed-post" data-local={post.local ? '' : undefined} className={cn(glassPanel, 'flex flex-col gap-4 p-5 transition-colors duration-200 hover:border-white/22 @max-app-phone/app:p-4')}>
      <div className="flex items-center gap-3">
        <Avatar className="size-11">
          <AvatarFallback className="bg-surface-3 text-meta text-foreground">{post.initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <h3 id={titleId} className="truncate text-body font-semibold text-foreground">
            {post.authorName}
          </h3>
          <p className="truncate text-meta text-muted-foreground">
            <time dateTime={post.publishedAt}>{post.publishedLabel}</time>
            {post.local && <span data-slot="local-badge"> · {labels.local}</span>}
          </p>
        </div>
        <PostMenu post={post} labels={labels} triggerRef={menuRef} onHide={onHide && (() => onHide(post.id))} onDelete={onDelete && (() => onDelete(post.id))} />
      </div>
      {post.text && <p className="text-chat break-words whitespace-pre-line text-foreground">{post.text}</p>}
      {post.attachment && <Attachment attachment={post.attachment} labels={labels} />}
      <div className="-ml-2 flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          aria-label={labels.like(post.likeCount)}
          aria-pressed={post.liked}
          disabled={!onToggleLike}
          onClick={onToggleLike && (() => onToggleLike(post.id))}
          className={action}
        >
          <LikeHeart liked={post.liked} strokeWidth={1.5} />
          <span className="tabular-nums">{post.likeCount}</span>
        </Button>
        {/* Not wired to a backend yet: disabled and named so — no illusion of a saved comment or share. */}
        <Button variant="ghost" size="sm" disabled aria-label={`${labels.comments(post.commentCount)} — ${labels.unavailable}`} title={labels.unavailable} className={action}>
          <MessageCircle aria-hidden="true" strokeWidth={1.5} />
          <span className="tabular-nums">{post.commentCount}</span>
        </Button>
        <Button variant="ghost" size="sm" disabled aria-label={`${labels.share} — ${labels.unavailable}`} title={labels.unavailable} className={action}>
          <Share2 aria-hidden="true" strokeWidth={1.5} />
        </Button>
      </div>
    </article>
  );
}

/**
 * The Home page (D-18): a page header, the composer and the social feed — posts as ARIA feed articles on translucent
 * panels. The whole page scrolls as one. Presentational: posts and actions
 * come through props; an action without a handler renders disabled, unavailable ones say so in their
 * accessible name. After hide / undo / delete the feed puts focus somewhere sensible and announces it.
 */
export function FeedWidget({ labels, posts, status = 'ready', onRetry, onToggleLike, onHide, onUndoHide, onDelete, composer, aside, className }: FeedWidgetProps) {
  const titleId = useId();
  const feedRef = useRef<HTMLDivElement>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; target: FocusTarget } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const clearFocus = useCallback(() => setFocusRequest(null), []);

  const hide = onHide && ((id: string) => {
    onHide(id);
    setFocusRequest({ id, target: 'undo' });
    setAnnouncement(labels.announcements.hidden);
  });
  const undoHide = onUndoHide && ((id: string) => {
    onUndoHide(id);
    setFocusRequest({ id, target: 'menu' });
    setAnnouncement(labels.announcements.restored);
  });
  const remove = onDelete && ((id: string) => {
    onDelete(id);
    setAnnouncement(labels.announcements.deleted);
    // The post is gone: focus the feed itself, the nearest stable landmark.
    queueMicrotask(() => feedRef.current?.focus());
  });

  return (
    <section aria-labelledby={titleId} data-slot="feed" className={cn('flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      {/* The posts fade out above the player instead of being cut off; the scrollbar is beside them, in the gutter. */}
      <ScrollArea className="-mr-3.5 min-h-0 flex-1 mask-b-from-[calc(100%-28px)]">
        <div className="motion-cascade mx-auto flex w-full max-w-[calc(52rem+0.875rem)] flex-col gap-3.5 pt-1 pr-3.5 pb-6">
          <div data-slot="page-header" className="mb-2.5 flex flex-col gap-1.5">
            <h2 id={titleId} className={cn(pageTitle, 'outline-none')}>
              {labels.title}
            </h2>
            <p className="text-chat text-muted-foreground">{labels.subtitle}</p>
          </div>
          {composer}
          {aside}
          {status === 'loading' && posts.length === 0 && <p className="py-10 text-center text-body text-muted-foreground">{labels.loading}</p>}
          {status === 'error' && (
            <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center text-body text-muted-foreground">
              <p>{labels.error}</p>
              {onRetry && (
                <Button variant="outline" size="sm" onClick={onRetry}>
                  {labels.retry}
                </Button>
              )}
            </div>
          )}
          {status === 'ready' && posts.length === 0 && <p className="py-10 text-center text-body text-muted-foreground">{labels.empty}</p>}
          {posts.length > 0 && (
            <div ref={feedRef} tabIndex={-1} role="feed" aria-label={labels.posts} aria-busy={status === 'loading' || undefined} data-motion="nested" className="motion-cascade [--motion-after:100ms] flex flex-col gap-3.5 rounded-(--glass-radius) outline-none">
              {posts.map((post, index) => (
                <PostCard
                  key={post.id}
                  post={post}
                  index={index}
                  total={posts.length}
                  labels={labels}
                  focus={focusRequest?.id === post.id ? focusRequest.target : null}
                  onFocused={clearFocus}
                  onToggleLike={onToggleLike}
                  onHide={hide}
                  onUndoHide={undoHide}
                  onDelete={remove}
                />
              ))}
            </div>
          )}
          <p aria-live="polite" className="sr-only" data-testid="feed-announcer">
            {announcement}
          </p>
        </div>
      </ScrollArea>
    </section>
  );
}
