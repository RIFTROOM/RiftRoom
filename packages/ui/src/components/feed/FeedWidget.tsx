import { useId } from 'react';
import { Heart, MessageCircle, Music, Share2, Sparkles } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { ScrollArea } from '../../primitives/scroll-area';

/** Presentation DTOs (not transport contracts): everything is already formatted for display. */
export type FeedAttachmentItem =
  | { kind: 'track'; title: string; artist: string; durationLabel: string }
  | { kind: 'image'; alt: string; /** Seed of the monochrome demo illustration (no image files). */ seed: number }
  | { kind: 'recommendation'; title: string; artist: string; note: string };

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
}

export interface FeedWidgetProps {
  labels: FeedWidgetLabels;
  posts: readonly FeedPostItem[];
  status?: 'loading' | 'ready' | 'error';
  onRetry?: () => void;
  onToggleLike?: (id: string) => void;
  className?: string;
}

/** A monochrome abstract illustration (inline SVG — the demo has no image files). */
function DemoImage({ alt, seed }: { alt: string; seed: number }) {
  const gradient = useId();
  const cx = 0.18 + ((seed * 37) % 64) / 100;
  const cy = 0.12 + ((seed * 53) % 70) / 100;
  return (
    <svg role="img" aria-label={alt} viewBox="0 0 160 90" preserveAspectRatio="none" className="aspect-[16/9] w-full overflow-hidden rounded-xl bg-surface-2">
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

function Attachment({ attachment, labels }: { attachment: FeedAttachmentItem; labels: FeedWidgetLabels }) {
  if (attachment.kind === 'image') return <DemoImage alt={attachment.alt} seed={attachment.seed} />;
  const recommended = attachment.kind === 'recommendation';
  const Icon = recommended ? Sparkles : Music;
  return (
    <div className="flex items-center gap-4 rounded-xl bg-surface-2 p-3">
      <div aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-surface-3 text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.5} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-caption text-muted-foreground">{recommended ? labels.recommendation : labels.track}</p>
        <p className="truncate text-body font-medium text-foreground">{attachment.title}</p>
        <p className="truncate text-meta text-muted-foreground">{attachment.artist}</p>
        {recommended && <p className="mt-1 text-meta text-muted-foreground">{attachment.note}</p>}
      </div>
      {attachment.kind === 'track' && <span className="shrink-0 text-meta text-muted-foreground tabular-nums">{attachment.durationLabel}</span>}
    </div>
  );
}

function PostCard({ post, index, total, labels, onToggleLike }: { post: FeedPostItem; index: number; total: number; labels: FeedWidgetLabels; onToggleLike?: (id: string) => void }) {
  const titleId = useId();
  const action = 'gap-1.5 px-2 text-muted-foreground hover:text-foreground aria-pressed:text-foreground';
  return (
    <article aria-labelledby={titleId} aria-posinset={index + 1} aria-setsize={total} data-slot="feed-post" className="flex flex-col gap-4 rounded-2xl bg-surface-1 p-5">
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
          </p>
        </div>
      </div>
      {post.text && <p className="text-chat text-foreground">{post.text}</p>}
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
          <Heart aria-hidden="true" strokeWidth={1.5} fill={post.liked ? 'currentColor' : 'none'} />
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
 * The Home page (D-15, Apple-inspired): a page header and the social feed — posts as ARIA feed
 * articles on soft cards. The whole page scrolls as one. Presentational: posts and actions come through
 * props; an action without a handler renders disabled, unavailable ones say so in their accessible name.
 */
export function FeedWidget({ labels, posts, status = 'ready', onRetry, onToggleLike, className }: FeedWidgetProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-slot="feed" className={cn('flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex w-full max-w-[46rem] flex-col gap-4 pt-2 pb-6">
          <div data-slot="page-header" className="mb-4 flex flex-col gap-1">
            <h2 id={titleId} className="text-display font-semibold">
              {labels.title}
            </h2>
            <p className="text-lead text-muted-foreground">{labels.subtitle}</p>
          </div>
          {status === 'loading' && <p className="py-10 text-center text-body text-muted-foreground">{labels.loading}</p>}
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
          {status === 'ready' && posts.length > 0 && (
            <div role="feed" aria-label={labels.posts} className="flex flex-col gap-4">
              {posts.map((post, index) => (
                <PostCard key={post.id} post={post} index={index} total={posts.length} labels={labels} onToggleLike={onToggleLike} />
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </section>
  );
}
