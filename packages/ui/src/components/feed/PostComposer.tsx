import { useId, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ImagePlus, Music, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { Textarea } from '../../primitives/textarea';
import { TrackCover } from '../music/TrackCover';
import { glassPanel } from '../shell/glass';
import type { FeedAttachmentItem } from './FeedWidget';

export interface PostComposerLabels {
  /** Accessible name of the composer region, e.g. "Нова публікація". */
  region: string;
  placeholder: string;
  attachTrack: string;
  /** Why the track action is disabled (nothing plays), e.g. "Зараз нічого не грає". */
  attachTrackUnavailable: string;
  attachImage: string;
  removeAttachment: string;
  publish: string;
  cancel: string;
  /** Always visible: where the post goes (e.g. "лише на цьому пристрої"). */
  scope: string;
  errors: { 'empty-post': string; 'too-long': string };
  /** Characters left, shown near the limit. */
  remaining: (count: number) => string;
  /** Polite announcement after a successful publication. */
  published: string;
}

export type ComposerAttachmentItem = Extract<FeedAttachmentItem, { kind: 'track' } | { kind: 'image' }>;

export interface PostComposerProps {
  labels: PostComposerLabels;
  viewerInitials: string;
  value: string;
  onChange: (value: string) => void;
  attachment?: ComposerAttachmentItem | null;
  canAttachTrack?: boolean;
  onAttachTrack?: () => void;
  onAttachImage?: () => void;
  onRemoveAttachment?: () => void;
  /** Returns whether the post was published (false → the error comes back through `error`). */
  onPublish: () => boolean;
  onCancel: () => void;
  error?: 'empty-post' | 'too-long' | null;
  maxLength: number;
  /** Set right after a publication, so assistive technology hears it. */
  announcement?: string;
  className?: string;
}

/**
 * Composer of the Home feed (D-15): avatar, "what's new?", optional attachment (the track playing now
 * or a demo illustration), publish / cancel. Presentational — validation and publishing are the Social
 * module's use cases. Focus stays in the text field after publish, cancel or removing an attachment;
 * errors are announced and tied to the field. Ctrl / ⌘ + Enter publishes.
 */
export function PostComposer({
  labels,
  viewerInitials,
  value,
  onChange,
  attachment,
  canAttachTrack = false,
  onAttachTrack,
  onAttachImage,
  onRemoveAttachment,
  onPublish,
  onCancel,
  error,
  maxLength,
  announcement,
  className,
}: PostComposerProps) {
  const regionId = useId();
  const errorId = useId();
  const scopeId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const dirty = value.trim() !== '' || Boolean(attachment);
  const left = maxLength - value.trim().length;

  const publish = (event?: FormEvent) => {
    event?.preventDefault();
    onPublish();
    field.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) publish();
  };

  return (
    <section aria-labelledby={regionId} data-slot="post-composer" className={cn(
        glassPanel,
        '@container/composer p-4',
        // The field itself has no ring (it is borderless inside the card): the card shows keyboard focus
        // with a hairline instead, like the Chat composer (Stage 4.7, WCAG 2.4.7).
        'has-[textarea:focus-visible]:ring-1 has-[textarea:focus-visible]:ring-border-strong',
        className,
      )}
    >
      <h3 id={regionId} className="sr-only">
        {labels.region}
      </h3>
      <form onSubmit={publish} className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <Avatar aria-hidden="true" className="size-10">
            <AvatarFallback className="bg-surface-3 text-meta text-foreground">{viewerInitials}</AvatarFallback>
          </Avatar>
          <Textarea
            ref={field}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={labels.placeholder}
            aria-label={labels.placeholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={cn(error && errorId, scopeId) || undefined}
            rows={1}
            className="min-h-10 flex-1 resize-none border-0 bg-transparent px-0 text-chat focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent"
          />
        </div>

        {attachment && (
          <div className="ml-13 flex items-center gap-3 rounded-lg bg-surface-2 p-2.5" data-slot="composer-attachment">
            {attachment.kind === 'track' ? (
              <>
                {attachment.coverUrl ? (
                  <TrackCover track={{ id: attachment.title, coverUrl: attachment.coverUrl }} className="size-9 rounded-md" />
                ) : (
                  <Music aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                )}
                <span className="min-w-0 flex-1 truncate text-meta">
                  <span className="text-foreground">{attachment.title}</span> <span className="text-muted-foreground">· {attachment.artist}</span>
                </span>
              </>
            ) : (
              <>
                <ImagePlus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                <span className="min-w-0 flex-1 truncate text-meta text-foreground">{attachment.alt}</span>
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={labels.removeAttachment}
              onClick={() => {
                onRemoveAttachment?.();
                field.current?.focus();
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}

        {error && (
          <p id={errorId} role="alert" className="ml-13 text-meta text-danger">
            {labels.errors[error]}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-1 pl-12">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={canAttachTrack ? labels.attachTrack : `${labels.attachTrack} — ${labels.attachTrackUnavailable}`}
            title={canAttachTrack ? labels.attachTrack : labels.attachTrackUnavailable}
            disabled={!canAttachTrack || !onAttachTrack}
            onClick={onAttachTrack}
            className="text-muted-foreground hover:text-foreground"
          >
            <Music aria-hidden="true" strokeWidth={1.5} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={labels.attachImage}
            title={labels.attachImage}
            disabled={!onAttachImage}
            onClick={onAttachImage}
            className="text-muted-foreground hover:text-foreground"
          >
            <ImagePlus aria-hidden="true" strokeWidth={1.5} />
          </Button>
          {/* "Публікується лише на цьому пристрої…" must stay readable: a line of its own under the actions
              when the composer is narrow (it was truncated to "Публіку…" on phones), inline when wide. */}
          <p
            id={scopeId}
            className="order-last min-w-0 basis-full pt-1 text-caption text-pretty text-muted-foreground @2xl/composer:order-none @2xl/composer:ml-2 @2xl/composer:basis-0 @2xl/composer:flex-1 @2xl/composer:truncate @2xl/composer:pt-0"
          >
            {left < 200 ? `${labels.remaining(Math.max(0, left))} · ` : ''}
            {labels.scope}
          </p>
          {/* ml-auto: with the note on its own line, "Скасувати" / "Опублікувати" still sit on the right. */}
          {dirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => {
                onCancel();
                field.current?.focus();
              }}
            >
              {labels.cancel}
            </Button>
          )}
          <Button type="submit" size="sm" className={cn('rounded-full px-4', !dirty && 'ml-auto')}>
            {labels.publish}
          </Button>
        </div>
      </form>
      <p aria-live="polite" className="sr-only" data-testid="composer-announcer">
        {announcement}
      </p>
    </section>
  );
}
