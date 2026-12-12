import { useId, useState, type ReactNode } from 'react';
import { Heart, Minimize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { ScrollArea } from '../../primitives/scroll-area';
import { Slider } from '../../primitives/slider';
import { PlayerLibrary, PlayerQueue, PlayerVolume, type MusicPagePlayer } from './MusicPlayerSections';
import { TrackCover, type MusicTrackItem, type MusicWidgetLabels } from './MusicWidget';

export interface MusicPageLabels extends MusicWidgetLabels {
  /** Appended to the name of controls that are not available yet, e.g. "незабаром". */
  unavailable: string;
  /** Accessible name of the page's scroll area. */
  page: string;
  queueEmpty: string;
  library: string;
  liked: string;
  likedEmpty: string;
  /** What the library will hold later, e.g. "Плейлисти, альбоми й пошук музики — незабаром". */
  libraryNote: string;
}

export interface MusicPageProps {
  labels: MusicPageLabels;
  track: MusicTrackItem | null;
  isPlaying?: boolean;
  progress?: number;
  positionLabel?: string;
  durationLabel?: string;
  liked?: boolean;
  queue?: readonly MusicTrackItem[];
  /** Liked tracks the app knows of (the library's first shelf). */
  likedTracks?: readonly MusicTrackItem[];
  onPlayPause?: () => void;
  onToggleLike?: () => void;
  /** Not wired yet → the controls are disabled and say "незабаром". */
  onPrevious?: () => void;
  onNext?: () => void;
  onSeek?: (progress: number) => void;
  /** Leave the page: Music goes back to the context panel (Now Playing). */
  onCollapse?: () => void;
  /** Instead of "now playing", while the track loads, e.g. "Завантаження…". */
  statusLabel?: string;
  /** Why there is no sound — the browser waits for a press, or an error. Announced. */
  notice?: string;
  /** The real player and library (Stage 8); absent in the demo. */
  player?: MusicPagePlayer;
  className?: string;
}

function TrackRow({ track }: { track: MusicTrackItem }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <TrackCover track={track} className="size-10 rounded-md" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium">{track.title}</span>
        <span className="truncate text-meta text-muted-foreground">{track.artist}</span>
      </span>
      <span className="shrink-0 text-caption text-muted-foreground tabular-nums">{track.durationLabel}</span>
    </li>
  );
}

function Shelf({ title, empty, tracks, note, level = 3 }: { title: string; empty: string; tracks: readonly MusicTrackItem[]; note?: ReactNode; level?: 3 | 4 }) {
  const headingId = useId();
  const Heading = level === 3 ? 'h3' : 'h4';
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <Heading id={headingId} className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">
        {title}
      </Heading>
      {tracks.length === 0 ? (
        <p className="py-2 text-body text-muted-foreground">{empty}</p>
      ) : (
        <ol aria-labelledby={headingId} className="flex flex-col divide-y divide-border">
          {tracks.map((track) => (
            <TrackRow key={track.id} track={track} />
          ))}
        </ol>
      )}
      {note}
    </section>
  );
}

/**
 * The Music section (D-15, redesign 3/3): a page of the platform, not an enlarged widget. Now playing
 * (artwork, title, artist, like, progress, transport), then "up next" and the library's first shelf
 * ("liked") side by side when there is room, stacked when not — one scroll for the page. Controls
 * without a handler are disabled and named "… — незабаром" (the demo session has no sound). With `player` the same page
 * has volume, search, the catalogue and an editable queue. It still makes no sound itself: every control is a callback.
 */
export function MusicPage({
  labels,
  track,
  isPlaying = false,
  progress = 0,
  positionLabel = '0:00',
  durationLabel,
  liked = false,
  queue = [],
  likedTracks = [],
  onPlayPause,
  onToggleLike,
  onPrevious,
  onNext,
  onSeek,
  onCollapse,
  statusLabel,
  notice,
  player,
  className,
}: MusicPageProps) {
  // While the thumb is dragged it follows the pointer; the seek itself is one, at the end.
  const [dragged, setDragged] = useState<number | null>(null);
  const titleId = useId();
  const duration = durationLabel ?? track?.durationLabel ?? '–:––';
  // In the real player a disabled button means "nothing there", not "coming soon".
  const soon = (handler?: () => void) => (handler || player ? undefined : labels.unavailable);
  const name = (label: string, handler?: () => void) => (soon(handler) ? `${label} — ${labels.unavailable}` : label);
  const transport = 'size-11 text-foreground disabled:text-subtle-foreground';

  return (
    <section aria-labelledby={titleId} data-slot="music-page" className={cn('@container/music flex h-full min-h-0 w-full min-w-0 flex-col', className)}>
      <div data-slot="page-header" className="flex min-w-0 items-center justify-between gap-3 pt-2 pb-4">
        <h2 id={titleId} className="min-w-0 truncate text-display font-semibold">
          {labels.title}
        </h2>
        {onCollapse && (
          <Button variant="ghost" size="icon-lg" aria-label={labels.collapse} title={labels.collapse} onClick={onCollapse} className="shrink-0 text-muted-foreground">
            <Minimize2 aria-hidden="true" strokeWidth={1.5} />
          </Button>
        )}
      </div>

      <ScrollArea className="min-h-0 flex-1 border-t">
        <div aria-label={labels.page} className={cn('relative flex flex-col gap-10 pt-6 pb-8', player && 'pr-4')}>
          {/*
           * `relative`: the visually hidden labels are absolute; they must scroll with the page, not stretch the app frame.
           * `pr-4`: the library makes the page scroll, and the scrollbar lies over the content.
           */}
          {/* Now playing: artwork beside the details when there is room, above them when not. */}
          <div data-slot="music-now" className="flex flex-col gap-6 @2xl/music:flex-row @2xl/music:items-end @2xl/music:gap-10">
            <TrackCover track={track} className="aspect-square w-full max-w-[min(18rem,32dvh)] self-center @2xl/music:w-64 @2xl/music:self-auto @5xl/music:w-80 @5xl/music:max-w-80" />
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              <div className="flex min-w-0 items-end justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">
                    {track ? (statusLabel ?? labels.nowPlaying) : labels.nothingPlaying}
                  </p>
                  {track ? (
                    <>
                      <h3 className="mt-2 line-clamp-2 text-headline font-semibold break-words @5xl/music:text-display">{track.title}</h3>
                      <p className="truncate text-lead text-muted-foreground">{track.artist}</p>
                      {track.attribution && <p className="mt-1 text-meta break-words text-muted-foreground">{track.attribution}</p>}
                    </>
                  ) : (
                    <p className="mt-2 text-body text-muted-foreground">{labels.nothingPlayingHint}</p>
                  )}
                </div>
                {track && onToggleLike && (
                  <Button variant="ghost" size="icon-lg" aria-label={labels.like} aria-pressed={liked} onClick={onToggleLike} className="shrink-0 text-muted-foreground aria-pressed:text-foreground">
                    <Heart aria-hidden="true" strokeWidth={1.5} fill={liked ? 'currentColor' : 'none'} />
                  </Button>
                )}
              </div>

              {notice && (
                <p role="alert" className="max-w-xl rounded-lg bg-surface-2 px-4 py-3 text-body">
                  {notice}
                </p>
              )}

              <div className="flex max-w-xl flex-col gap-2">
                <Slider
                  aria-label={labels.position}
                  aria-valuetext={labels.positionValue(positionLabel, duration)}
                  value={[track ? (dragged ?? progress) : 0]}
                  max={100}
                  step={player?.seekStep ?? 0.1}
                  disabled={!track || !onSeek}
                  onValueChange={([value]) => value !== undefined && setDragged(value)}
                  // Dragged back to where it was: the slider reports no commit, so the pointer's end lets go too.
                  onLostPointerCapture={() => setDragged(null)}
                  onValueCommit={([value]) => {
                    setDragged(null);
                    if (value !== undefined) onSeek?.(value);
                  }}
                />
                <div aria-hidden="true" className="flex justify-between text-caption text-muted-foreground tabular-nums">
                  <span>{track ? positionLabel : '–:––'}</span>
                  <span>{track ? duration : '–:––'}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 @2xl/music:justify-start">
                <Button variant="ghost" size="icon" aria-label={name(labels.previous, onPrevious)} title={soon(onPrevious)} disabled={!track || !onPrevious} onClick={onPrevious} className={transport}>
                  <SkipBack aria-hidden="true" strokeWidth={1.5} />
                </Button>
                <Button
                  aria-label={isPlaying ? labels.pause : labels.play}
                  disabled={!track || !onPlayPause}
                  onClick={onPlayPause}
                  className="size-14 rounded-full p-0 [&_svg:not([class*=size-])]:size-5"
                >
                  {isPlaying ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
                </Button>
                <Button variant="ghost" size="icon" aria-label={name(labels.next, onNext)} title={soon(onNext)} disabled={!track || !onNext} onClick={onNext} className={transport}>
                  <SkipForward aria-hidden="true" strokeWidth={1.5} />
                </Button>
                {player && <PlayerVolume player={player} />}
              </div>
            </div>
          </div>

          {/* Up next and the library: two columns divided by a hairline when wide, stacked when narrow. */}
          <div className="grid gap-10 border-t pt-8 @3xl/music:grid-cols-2 @3xl/music:gap-12">
            {player ? (
              <>
                <PlayerQueue title={labels.upNext} empty={labels.queueEmpty} playLabel={labels.play} queue={queue} player={player} />
                <PlayerLibrary title={labels.library} likedTitle={labels.liked} playLabel={labels.play} player={player} current={track && { id: track.id, isPlaying, playingLabel: labels.nowPlaying }} />
              </>
            ) : (
              <>
                <Shelf title={labels.upNext} empty={labels.queueEmpty} tracks={queue} />
                <div className="flex min-w-0 flex-col gap-4">
                  <h3 className="text-title font-normal">{labels.library}</h3>
                  <Shelf level={4} title={labels.liked} empty={labels.likedEmpty} tracks={likedTracks} note={<p className="text-meta text-muted-foreground">{labels.libraryNote}</p>} />
                </div>
              </>
            )}
          </div>
        </div>
      </ScrollArea>
    </section>
  );
}
