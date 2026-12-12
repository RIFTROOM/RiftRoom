import { useId } from 'react';
import { ChevronRight, Heart, Pause, Play } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { TrackCover, type MusicTrackItem, type MusicWidgetLabels } from './MusicWidget';

export interface NowPlayingProps {
  labels: Pick<MusicWidgetLabels, 'nowPlaying' | 'nothingPlaying' | 'nothingPlayingHint' | 'play' | 'pause' | 'like' | 'position' | 'positionValue' | 'expand'>;
  track: MusicTrackItem | null;
  isPlaying?: boolean;
  /** 0–100. */
  progress?: number;
  positionLabel?: string;
  durationLabel?: string;
  liked?: boolean;
  onPlayPause?: () => void;
  onToggleLike?: () => void;
  /** Opens the Music page. */
  onOpen?: () => void;
  /** Why there is no sound — the browser waits for a press, or an error. Announced. */
  notice?: string;
  className?: string;
}

/**
 * Compact Now Playing for the context panel (D-15, redesign 3/3): a quiet system component —
 * artwork, title, artist, like, play / pause, a thin progress line and a way to the Music page. No
 * queue, no transport row: the full player is the Music page. Presentational: it reads the one
 * playback session through props and owns nothing.
 */
export function NowPlaying({ labels, track, isPlaying = false, progress = 0, positionLabel = '0:00', durationLabel, liked = false, onPlayPause, onToggleLike, onOpen, notice, className }: NowPlayingProps) {
  const titleId = useId();
  const duration = durationLabel ?? track?.durationLabel ?? '–:––';
  const value = track ? Math.min(100, Math.max(0, progress)) : 0;
  return (
    <section aria-labelledby={titleId} data-slot="now-playing" className={cn('flex flex-col gap-4 px-2', className)}>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 id={titleId} className="text-title font-normal">
          {labels.nowPlaying}
        </h2>
        {onOpen && (
          <Button variant="ghost" size="icon" aria-label={labels.expand} title={labels.expand} onClick={onOpen} className="-mr-2 text-muted-foreground hover:text-foreground">
            <ChevronRight aria-hidden="true" strokeWidth={1.5} />
          </Button>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-3">
        <TrackCover track={track} className="size-14 rounded-lg" />
        <div className="flex min-w-0 flex-1 flex-col">
          {track ? (
            <>
              <p className="truncate text-body font-medium text-foreground">{track.title}</p>
              <p className="truncate text-meta text-muted-foreground">{track.artist}</p>
            </>
          ) : (
            <>
              <p className="truncate text-body font-medium text-foreground">{labels.nothingPlaying}</p>
              <p className="line-clamp-2 text-meta text-muted-foreground">{labels.nothingPlayingHint}</p>
            </>
          )}
        </div>
        {track && onToggleLike && (
          <Button variant="ghost" size="icon" aria-label={labels.like} aria-pressed={liked} onClick={onToggleLike} className="shrink-0 text-muted-foreground aria-pressed:text-foreground">
            <Heart aria-hidden="true" strokeWidth={1.5} fill={liked ? 'currentColor' : 'none'} />
          </Button>
        )}
        <Button
          aria-label={isPlaying ? labels.pause : labels.play}
          disabled={!track || !onPlayPause}
          onClick={onPlayPause}
          className="size-11 shrink-0 rounded-full p-0 [&_svg:not([class*=size-])]:size-4"
        >
          {isPlaying ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
        </Button>
      </div>

      {notice && (
        <p role="alert" className="text-meta text-muted-foreground">
          {notice}
        </p>
      )}

      {track && (
        <div className="flex flex-col gap-1.5">
          {/* Read-only: the Music page has the full slider. */}
          <progress
            aria-label={labels.position}
            aria-valuetext={labels.positionValue(positionLabel, duration)}
            max={100}
            value={Math.round(value)}
            className="h-1 w-full appearance-none overflow-hidden rounded-full bg-surface-3 [&::-moz-progress-bar]:bg-foreground [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-foreground"
          />
          <div aria-hidden="true" className="flex justify-between text-caption text-muted-foreground tabular-nums">
            <span>{positionLabel}</span>
            <span>{duration}</span>
          </div>
        </div>
      )}
    </section>
  );
}
