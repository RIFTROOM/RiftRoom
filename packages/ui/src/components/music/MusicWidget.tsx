import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { Heart, Pause, Play, Repeat, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { ScrollArea } from '../../primitives/scroll-area';
import { Slider } from '../../primitives/slider';
import { WidgetPanel } from '../workspace/WidgetPanel';
import type { WorkspacePlacement } from '../workspace/WorkspaceDock';

/** Presentation DTO: display-ready strings, no transport contracts. */
export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  genre?: string;
  coverUrl?: string;
  durationLabel: string;
  /** The credit line the licence asks to show with the track. */
  attribution?: string;
}

export interface MusicWidgetLabels {
  title: string;
  expand: string;
  collapse: string;
  nowPlaying: string;
  nothingPlaying: string;
  nothingPlayingHint: string;
  play: string;
  pause: string;
  previous: string;
  next: string;
  like: string;
  shuffle: string;
  repeat: string;
  position: string;
  /** e.g. (position, duration) => `${position} з ${duration}` */
  positionValue: (position: string, duration: string) => string;
  upNext: string;
}

export interface MusicWidgetProps {
  placement: WorkspacePlacement;
  labels: MusicWidgetLabels;
  /** `null` when nothing is playing. */
  track: MusicTrackItem | null;
  isPlaying?: boolean;
  /** 0–100. */
  progress?: number;
  positionLabel?: string;
  durationLabel?: string;
  queue?: readonly MusicTrackItem[];
  liked?: boolean;
  shuffle?: boolean;
  repeat?: boolean;
  onPlayPause?: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onSeek?: (progress: number) => void;
  onToggleLike?: () => void;
  onToggleShuffle?: () => void;
  onToggleRepeat?: () => void;
  onSelectQueueItem?: (id: string) => void;
  onExpand?: () => void;
  onCollapse?: () => void;
  actions?: ReactNode;
  className?: string;
}

/** Quiet deterministic placeholder artwork, neutral (D-15) — only when there is no cover image. */
function coverStyle(seed: string): CSSProperties {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const x = 30 + (Math.abs(hash >> 3) % 50);
  const light = 0.42 + (Math.abs(hash) % 14) / 100;
  return {
    background: `radial-gradient(120% 75% at ${x}% 30%, oklch(${light} 0 0 / 0.5), transparent 62%), radial-gradient(90% 60% at ${100 - x}% 95%, oklch(0.3 0 0 / 0.7), transparent 70%), var(--surface-2)`,
  };
}

/** The cover, or a quiet picture instead of one that is missing or could not be loaded. `eager` — it is the main thing on the screen. */
export function TrackCover({ track, eager = false, className }: { track: Pick<MusicTrackItem, 'id' | 'coverUrl'> | null; eager?: boolean; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className={cn('relative shrink-0 overflow-hidden rounded-xl bg-surface-2', className)}>
      {track?.coverUrl && track.coverUrl !== broken ? (
        <img src={track.coverUrl} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(track.coverUrl ?? null)} className="size-full object-cover" />
      ) : (
        <div aria-hidden="true" className="size-full" style={track ? coverStyle(track.id) : undefined} />
      )}
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
  className,
}: {
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled || !onClick}
      onClick={onClick}
      className={cn('text-foreground aria-pressed:text-signal', className)}
    >
      {children}
    </Button>
  );
}

function Controls({ props, large }: { props: MusicWidgetProps; large: boolean }) {
  const { labels, track, isPlaying } = props;
  const noTrack = track === null;
  return (
    <div className={cn('flex items-center', props.onToggleShuffle || props.onToggleRepeat ? 'justify-between' : 'justify-center gap-6')}>
      {props.onToggleShuffle && (
        <IconButton label={labels.shuffle} onClick={props.onToggleShuffle} pressed={props.shuffle} disabled={noTrack} className="text-muted-foreground">
          <Shuffle aria-hidden="true" strokeWidth={1.5} />
        </IconButton>
      )}
      <IconButton label={labels.previous} onClick={props.onPrevious} disabled={noTrack}>
        <SkipBack aria-hidden="true" strokeWidth={1.5} />
      </IconButton>
      <Button
        variant="outline"
        aria-label={isPlaying ? labels.pause : labels.play}
        disabled={noTrack || !props.onPlayPause}
        onClick={props.onPlayPause}
        className={cn(
          'rounded-full border-border bg-surface-2 p-0 hover:bg-surface-3 [&_svg:not([class*=size-])]:size-5',
          large ? 'size-16' : 'size-14',
        )}
      >
        {isPlaying ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
      </Button>
      <IconButton label={labels.next} onClick={props.onNext} disabled={noTrack}>
        <SkipForward aria-hidden="true" strokeWidth={1.5} />
      </IconButton>
      {props.onToggleRepeat && (
        <IconButton label={labels.repeat} onClick={props.onToggleRepeat} pressed={props.repeat} disabled={noTrack} className="text-muted-foreground">
          <Repeat aria-hidden="true" strokeWidth={1.5} />
        </IconButton>
      )}
    </div>
  );
}

function Progress({ props }: { props: MusicWidgetProps }) {
  const { labels, track, progress = 0, positionLabel = '0:00', durationLabel = track?.durationLabel ?? '0:00' } = props;
  return (
    <div className="flex flex-col gap-2">
      <Slider
        aria-label={labels.position}
        aria-valuetext={labels.positionValue(positionLabel, durationLabel)}
        value={[track ? progress : 0]}
        max={100}
        step={0.1}
        disabled={!track || !props.onSeek}
        onValueChange={([value]) => value !== undefined && props.onSeek?.(value)}
      />
      <div aria-hidden="true" className="flex justify-between text-caption text-muted-foreground tabular-nums">
        <span>{track ? positionLabel : '–:––'}</span>
        <span>{track ? durationLabel : '–:––'}</span>
      </div>
    </div>
  );
}

function TrackInfo({ props, size }: { props: MusicWidgetProps; size: 'dock' | 'stage' }) {
  const { labels, track } = props;
  return (
    <div className="flex min-w-0 flex-col">
      <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">{track ? labels.nowPlaying : labels.nothingPlaying}</p>
      {track ? (
        <>
          <p className={cn('mt-2 line-clamp-2 font-medium break-words', size === 'stage' ? 'text-display' : 'text-lead')}>{track.title}</p>
          <p className={cn('truncate text-muted-foreground', size === 'stage' ? 'text-lead' : 'text-body')}>{track.artist}</p>
        </>
      ) : (
        <p className="mt-2 text-body text-muted-foreground">{labels.nothingPlayingHint}</p>
      )}
    </div>
  );
}

function LikeButton({ props }: { props: MusicWidgetProps }) {
  if (!props.onToggleLike || !props.track) return null;
  return (
    <IconButton label={props.labels.like} onClick={props.onToggleLike} pressed={props.liked} className="text-muted-foreground">
      <Heart aria-hidden="true" strokeWidth={1.5} fill={props.liked ? 'currentColor' : 'none'} />
    </IconButton>
  );
}

function Queue({ props }: { props: MusicWidgetProps }) {
  const headingId = useId();
  const queue = props.queue ?? [];
  if (queue.length === 0) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <h3 id={headingId} className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">
        {props.labels.upNext}
      </h3>
      <ScrollArea className="-mx-2 min-h-0 flex-1">
        <ol aria-labelledby={headingId} className="flex flex-col gap-0.5 px-2">
          {queue.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={!props.onSelectQueueItem}
                onClick={() => props.onSelectQueueItem?.(item.id)}
                className="flex w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-left outline-none enabled:hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default"
              >
                <TrackCover track={item} className="size-10 rounded-md" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-medium">{item.title}</span>
                  <span className="truncate text-meta text-muted-foreground">{item.artist}</span>
                </span>
                <span className="shrink-0 text-caption text-muted-foreground tabular-nums">{item.durationLabel}</span>
              </button>
            </li>
          ))}
        </ol>
      </ScrollArea>
    </div>
  );
}

/**
 * Music as a dockable widget (DESIGN §5.2). Purely presentational: it never creates audio or a
 * playback engine — every control is a callback, and controls without a callback are disabled.
 */
export function MusicWidget(props: MusicWidgetProps) {
  const titleId = useId();
  const { placement, labels, track } = props;

  return (
    <WidgetPanel
      placement={placement}
      titleId={titleId}
      title={labels.title}
      actions={props.actions}
      onExpand={props.onExpand}
      expandLabel={labels.expand}
      onCollapse={props.onCollapse}
      collapseLabel={labels.collapse}
      className={props.className}
    >
      {placement === 'dock-shared' && (
        <>
          <div className="flex min-w-0 gap-5">
            <TrackCover track={track} className="size-28 @[20rem]/widget:size-36" />
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <TrackInfo props={props} size="dock" />
              <div className="flex justify-end">
                <LikeButton props={props} />
              </div>
            </div>
          </div>
          <Progress props={props} />
          <Controls props={props} large={false} />
        </>
      )}

      {placement === 'dock-full' && (
        <>
          <TrackCover track={track} className="aspect-square w-full max-w-72 self-center" />
          <div className="flex items-end justify-between gap-3">
            <TrackInfo props={props} size="dock" />
            <LikeButton props={props} />
          </div>
          <Progress props={props} />
          <Controls props={props} large={false} />
          <Queue props={props} />
        </>
      )}

      {placement === 'stage' && (
        // Two columns from a 28rem-wide widget; narrower (mobile) stacks and scrolls instead of clipping.
        <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto @md/widget:flex-row @md/widget:gap-10 @md/widget:overflow-visible @3xl/widget:gap-12">
          <TrackCover
            track={track}
            className="aspect-square w-full max-w-80 shrink-0 self-center @md/widget:w-[42%] @md/widget:max-w-[420px] @md/widget:self-start"
          />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-8">
            <div className="flex items-end justify-between gap-4">
              <TrackInfo props={props} size="stage" />
              <LikeButton props={props} />
            </div>
            <Progress props={props} />
            <Controls props={props} large />
            <Queue props={props} />
          </div>
        </div>
      )}
    </WidgetPanel>
  );
}

export interface MusicMiniPlayerProps {
  /** Accessible name of the region, e.g. "Міні-плеєр". */
  label: string;
  labels: Pick<MusicWidgetLabels, 'play' | 'pause' | 'nothingPlaying' | 'expand'>;
  track: MusicTrackItem | null;
  isPlaying?: boolean;
  progress?: number;
  onPlayPause?: () => void;
  /** Opens the Music page. */
  onOpen?: () => void;
  /** Why there is no sound; shown in place of the artist and announced. */
  notice?: string;
  className?: string;
}

/**
 * Compact mini player above the bottom navigation (phones, tablets — where the context panel is not
 * shown): track and play / pause on 44 px touch targets; the track opens the Music page. It drives
 * the same playback session as every other Music view (props only, no engine of its own).
 */
export function MusicMiniPlayer({ label, labels, track, isPlaying, progress = 0, onPlayPause, onOpen, notice, className }: MusicMiniPlayerProps) {
  return (
    <section aria-label={label} data-slot="music-mini-player" className={cn('relative border-t bg-sidebar px-3 py-1.5', className)}>
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-border">
        <div className="h-px bg-foreground" style={{ width: `${track ? progress : 0}%` }} />
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          disabled={!onOpen}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TrackCover track={track} className="size-10 rounded-md" />
          {/* The name is the visible track plus the action, so voice control matches what is seen (WCAG 2.5.3). */}
          <span className="sr-only">{labels.expand}:</span>{' '}
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body font-medium">{track?.title ?? labels.nothingPlaying}</span>{' '}
            {track && !notice && <span className="truncate text-meta text-muted-foreground">{track.artist}</span>}
            {notice && (
              <span role="alert" className="line-clamp-2 text-meta text-muted-foreground">
                {notice}
              </span>
            )}
          </span>
        </button>
        <Button variant="ghost" aria-label={isPlaying ? labels.pause : labels.play} disabled={!track || !onPlayPause} onClick={onPlayPause} className="size-11 shrink-0 p-0">
          {isPlaying ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
        </Button>
      </div>
    </section>
  );
}
