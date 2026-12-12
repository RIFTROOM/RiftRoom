import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Heart, ListPlus, Play, Volume2, VolumeX, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { Slider } from '../../primitives/slider';
import { SearchField } from '../chat/ChatWidget';
import { TrackCover, type MusicTrackItem } from './MusicWidget';

/** Names of the controls of a real player; the ones about a track take its title, so each is unique for a screen reader. */
export interface MusicPlayerLabels {
  volume: string;
  mute: string;
  unmute: string;
  search: string;
  catalogue: string;
  loading: string;
  more: string;
  retry: string;
  clearQueue: string;
  likeTrack: (title: string) => string;
  queueTrack: (title: string) => string;
  moveUp: (title: string) => string;
  moveDown: (title: string) => string;
  removeFromQueue: (title: string) => string;
}

export interface MusicLibraryItem extends MusicTrackItem {
  liked: boolean;
}

export interface MusicLibraryList {
  tracks: readonly MusicLibraryItem[];
  busy: boolean;
  hasMore: boolean;
  /** Shown instead of an empty list. */
  empty: string;
  /** The list could not be loaded: shown with a retry. */
  error?: string;
  onMore: () => void;
  onRetry: () => void;
}

/** What a real player adds to the Music page (Stage 8). Without it the page is the demo one. */
export interface MusicPagePlayer {
  labels: MusicPlayerLabels;
  /** 0–100. */
  volume: number;
  onVolume: (volume: number) => void;
  /** Percent of the track per arrow key and drag step. */
  seekStep: number;
  onPlayEntry: (entryId: string) => void;
  onRemoveEntry: (entryId: string) => void;
  onMoveEntry: (entryId: string, step: 1 | -1) => void;
  onClearQueue: () => void;
  /** Nobody is signed in: shown instead of the library. */
  locked?: string;
  query: string;
  onQuery: (query: string) => void;
  /** What a screen reader hears after a search, e.g. "Знайдено треків: 3". */
  resultsSummary: string;
  results: MusicLibraryList;
  liked: MusicLibraryList;
  /** A change of "liked" was not saved. */
  likeError?: string;
  onPlayTrack: (trackId: string) => void;
  onQueueTrack: (trackId: string) => void;
  onLikeTrack: (trackId: string) => void;
}

const rowButton = 'size-11 shrink-0 text-muted-foreground @xl/music:size-9';

/** The track the player has now, marked in the library: on a phone "now playing" is far above the pressed row. */
export interface CurrentTrack {
  readonly id: string;
  readonly isPlaying: boolean;
  /** Said after the row's name while it plays. */
  readonly playingLabel: string;
}

interface RowProps {
  track: MusicTrackItem;
  playLabel: string;
  onPlay: () => void;
  children: ReactNode;
  entry?: string;
  current?: CurrentTrack | null;
}

function Row({ track, playLabel, onPlay, children, entry, current }: RowProps) {
  const active = current?.id === track.id;
  const playing = active && current.isPlaying;
  return (
    <li data-entry={entry} className="flex min-w-0 items-center gap-1 py-1">
      <button
        type="button"
        onClick={onPlay}
        aria-current={active || undefined}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md py-1 text-left outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:bg-surface-2"
      >
        <span className="relative shrink-0">
          <TrackCover track={track} className="size-10 rounded-md" />
          {active && (
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center rounded-md bg-background/60 [&_svg]:size-4">
              {playing ? <Volume2 strokeWidth={1.5} /> : <Play fill="currentColor" strokeWidth={0} />}
            </span>
          )}
        </span>
        {/* The name is the action plus the visible text, so voice control matches what is seen (WCAG 2.5.3). */}
        <span className="sr-only">{playLabel}:</span>{' '}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body font-medium">{track.title}</span>{' '}
          <span className="truncate text-meta text-muted-foreground">{track.artist}</span>
        </span>{' '}
        <span className="shrink-0 text-caption text-muted-foreground tabular-nums">{track.durationLabel}</span>
        {playing && <span className="sr-only"> {current.playingLabel}</span>}
      </button>
      {children}
    </li>
  );
}

const eyebrow = 'text-caption font-medium tracking-eyebrow text-muted-foreground uppercase';

/** "Up next" with its order in the listener's hands (MUS-3). */
export function PlayerQueue({ title, empty, playLabel, queue, player }: { title: string; empty: string; playLabel: string; queue: readonly MusicTrackItem[]; player: MusicPagePlayer }) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const moved = useRef<{ id: string; action: 'up' | 'down' } | null>(null);
  const { labels } = player;

  // A moved row is re-inserted into the list, and the browser drops its focus: it goes back to the same control.
  useLayoutEffect(() => {
    const last = moved.current;
    moved.current = null;
    if (!last) return;
    const row = [...(list.current?.children ?? [])].find((item) => item instanceof HTMLElement && item.dataset['entry'] === last.id);
    const control = (action: string) => row?.querySelector<HTMLButtonElement>(`[data-action="${action}"]:not(:disabled)`);
    (control(last.action) ?? control(last.action === 'up' ? 'down' : 'up'))?.focus();
  });

  const move = (id: string, step: 1 | -1) => {
    moved.current = { id, action: step === -1 ? 'up' : 'down' };
    player.onMoveEntry(id, step);
  };
  const removeEntry = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    const row = event.currentTarget.closest('li');
    const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
    (neighbour?.querySelector<HTMLButtonElement>('[data-action="remove"]') ?? heading.current)?.focus();
    player.onRemoveEntry(id);
  };

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 id={headingId} ref={heading} tabIndex={-1} className={cn(eyebrow, 'outline-none')}>
          {title}
        </h3>
        {queue.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => {
              heading.current?.focus();
              player.onClearQueue();
            }}
          >
            {labels.clearQueue}
          </Button>
        )}
      </div>
      {queue.length === 0 ? (
        <p className="py-2 text-body text-muted-foreground">{empty}</p>
      ) : (
        <ol ref={list} aria-labelledby={headingId} className="flex flex-col divide-y divide-border">
          {queue.map((track, index) => (
            <Row key={track.id} entry={track.id} track={track} playLabel={playLabel} onPlay={() => player.onPlayEntry(track.id)}>
              <div className="flex shrink-0 items-center">
                <Button data-action="up" variant="ghost" size="icon" aria-label={labels.moveUp(track.title)} disabled={index === 0} onClick={() => move(track.id, -1)} className={rowButton}>
                  <ArrowUp aria-hidden="true" strokeWidth={1.5} />
                </Button>
                <Button data-action="down" variant="ghost" size="icon" aria-label={labels.moveDown(track.title)} disabled={index === queue.length - 1} onClick={() => move(track.id, 1)} className={rowButton}>
                  <ArrowDown aria-hidden="true" strokeWidth={1.5} />
                </Button>
                <Button data-action="remove" variant="ghost" size="icon" aria-label={labels.removeFromQueue(track.title)} onClick={(event) => removeEntry(event, track.id)} className={rowButton}>
                  <X aria-hidden="true" strokeWidth={1.5} />
                </Button>
              </div>
            </Row>
          ))}
        </ol>
      )}
    </section>
  );
}

function LibraryShelf({ title, list, playLabel, player, current }: { title: string; list: MusicLibraryList; playLabel: string; player: MusicPagePlayer; current: CurrentTrack | null }) {
  const headingId = useId();
  const { labels } = player;
  return (
    <section aria-labelledby={headingId} aria-busy={list.busy} className="flex min-w-0 flex-col gap-2">
      <h4 id={headingId} className={eyebrow}>
        {title}
      </h4>
      {list.tracks.length > 0 && (
        <ul aria-labelledby={headingId} className="flex flex-col divide-y divide-border">
          {list.tracks.map((track) => (
            <Row key={track.id} track={track} playLabel={playLabel} current={current} onPlay={() => player.onPlayTrack(track.id)}>
              <div className="flex shrink-0 items-center">
                <Button variant="ghost" size="icon" aria-label={labels.likeTrack(track.title)} aria-pressed={track.liked} onClick={() => player.onLikeTrack(track.id)} className={cn(rowButton, 'aria-pressed:text-foreground')}>
                  <Heart aria-hidden="true" strokeWidth={1.5} fill={track.liked ? 'currentColor' : 'none'} />
                </Button>
                <Button variant="ghost" size="icon" aria-label={labels.queueTrack(track.title)} onClick={() => player.onQueueTrack(track.id)} className={rowButton}>
                  <ListPlus aria-hidden="true" strokeWidth={1.5} />
                </Button>
              </div>
            </Row>
          ))}
        </ul>
      )}
      {list.error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-body text-muted-foreground">
          <span>{list.error}</span>
          <Button variant="outline" size="sm" onClick={list.onRetry}>
            {labels.retry}
          </Button>
        </div>
      ) : (
        list.tracks.length === 0 && <p className="py-2 text-body text-muted-foreground">{list.busy ? labels.loading : list.empty}</p>
      )}
      {list.hasMore && !list.error && (
        <Button variant="outline" size="sm" disabled={list.busy} onClick={list.onMore} className="self-start">
          {labels.more}
        </Button>
      )}
    </section>
  );
}

/** Search over the catalogue and "liked" (MUS-1, MUS-4). */
export function PlayerLibrary({ title, likedTitle, playLabel, player, current }: { title: string; likedTitle: string; playLabel: string; player: MusicPagePlayer; current: CurrentTrack | null }) {
  const searchId = useId();
  if (player.locked) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <h3 className="text-title font-normal">{title}</h3>
        <p className="text-body text-muted-foreground">{player.locked}</p>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-4">
        <h3 className="text-title font-normal">{title}</h3>
        <search>
          <SearchField id={searchId} placeholder={player.labels.search} value={player.query} onChange={player.onQuery} />
        </search>
        <output className="sr-only">{player.resultsSummary}</output>
        {player.likeError && (
          <p role="alert" className="text-body text-muted-foreground">
            {player.likeError}
          </p>
        )}
      </div>
      <LibraryShelf title={player.labels.catalogue} list={player.results} playLabel={playLabel} player={player} current={current} />
      <LibraryShelf title={likedTitle} list={player.liked} playLabel={playLabel} player={player} current={current} />
    </div>
  );
}

export function PlayerVolume({ player }: { player: MusicPagePlayer }) {
  const { labels, volume } = player;
  // What "unmute" goes back to.
  const audible = useRef(100);
  const toggleMute = () => {
    if (volume === 0) player.onVolume(audible.current);
    else {
      audible.current = volume;
      player.onVolume(0);
    }
  };
  return (
    <div className="flex w-36 items-center gap-2">
      <Button variant="ghost" size="icon" aria-label={volume === 0 ? labels.unmute : labels.mute} onClick={toggleMute} className="text-muted-foreground">
        {volume === 0 ? <VolumeX aria-hidden="true" strokeWidth={1.5} /> : <Volume2 aria-hidden="true" strokeWidth={1.5} />}
      </Button>
      <Slider aria-label={labels.volume} aria-valuetext={`${Math.round(volume)}%`} value={[volume]} max={100} step={5} onValueChange={([value]) => value !== undefined && player.onVolume(value)} />
    </div>
  );
}
