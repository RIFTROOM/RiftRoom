import { memo, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Ellipsis, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { durations, easings } from '../../motion/tokens';
import { LikeHeart, PlayingBars, PlayPause } from '../shell/icons';
import { musicFocus, MusicIconButton, MusicPill } from './controls';
import { TrackCover, type MusicTrackItem } from './TrackCover';

/** The ones about a track take its title, so each is unique for a screen reader. */
export interface TrackListLabels {
  play: string;
  pause: string;
  likeTrack: (title: string) => string;
  trackActions: (title: string) => string;
  moveUp: (title: string) => string;
  moveDown: (title: string) => string;
  removeFromQueue: (title: string) => string;
}

/** The track the player has now. */
export interface CurrentTrack {
  /** Of the row: a track in a list, an entry in the queue. */
  id: string;
  isPlaying: boolean;
}

export interface TrackActions {
  onPlay: (id: string) => void;
  /** Given a track, not an entry of the queue. */
  onLike?: (trackId: string) => void;
  onMore?: (trackId: string) => void;
  /** The queue: a row can go up, down and out. */
  onMove?: (id: string, step: 1 | -1) => void;
  onRemove?: (id: string) => void;
}

export interface TrackRowItem extends MusicTrackItem {
  /** The track behind an entry of the queue; default — `id`. */
  trackId?: string;
  liked: boolean;
}

interface RowProps extends TrackActions {
  track: TrackRowItem;
  number: number;
  state: 'idle' | 'current' | 'playing';
  /** An entry of the queue that may go up / down / out. */
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  canRemove?: boolean;
  labels: TrackListLabels;
}

const TrackRow = memo(function TrackRow({ track, number, state, canMoveUp = false, canMoveDown = false, canRemove = false, labels, onPlay, onLike, onMore, onMove, onRemove }: RowProps) {
  const playing = state === 'playing';
  const trackId = track.trackId ?? track.id;
  return (
    <li
      data-entry={track.id}
      className={cn(
        'relative flex items-center gap-4 rounded-xl px-2.5 py-[9px] transition-colors duration-160 [contain-intrinsic-size:auto_66px] [content-visibility:auto] hover:bg-glass-soft @max-app-phone/app:gap-1.5 @max-app-phone/app:px-0.5',
        state !== 'idle' && 'bg-glass-selected',
      )}
    >
      <span aria-hidden="true" className="w-[22px] shrink-0 text-sm text-[#b4b8c2] tabular-nums @max-app-phone/app:hidden">
        {playing ? <PlayingBars /> : number}
      </span>
      <button type="button" aria-current={state === 'idle' ? undefined : 'true'} onClick={() => onPlay(track.id)} className={cn('flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-[10px] text-left', musicFocus)}>
        <TrackCover track={track} className="size-12 rounded-[9px] @max-app-phone/app:size-[43px]" />
        {/* The name is the action plus the visible text, so voice control matches what is seen (WCAG 2.5.3). */}
        <span className="sr-only">{playing ? labels.pause : labels.play}:</span>{' '}
        <span className="min-w-0">
          <b className="block truncate text-[15px] font-semibold @max-app-phone/app:text-sm">{track.title}</b>{' '}
          <span className="block truncate text-sm text-glass-dim @max-app-phone/app:text-[13px]">{track.artist}</span>
        </span>
      </button>
      <span className="w-[24%] shrink-0 truncate text-sm text-glass-dim @max-app-phone/app:hidden">{track.genre}</span>
      {onLike && (
        <MusicIconButton label={labels.likeTrack(track.title)} pressed={track.liked} onClick={() => onLike(trackId)}>
          <LikeHeart liked={track.liked} />
        </MusicIconButton>
      )}
      <span className="w-[45px] shrink-0 text-[13px] text-[#c5c6ce] tabular-nums @max-app-phone/app:w-[35px]">{track.durationLabel}</span>
      {onMove && (
        <span className="flex shrink-0">
          <MusicIconButton data-action="up" label={labels.moveUp(track.title)} disabled={!canMoveUp} onClick={() => onMove(track.id, -1)} className="@max-app-phone/app:w-8">
            <ArrowUp aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
          <MusicIconButton data-action="down" label={labels.moveDown(track.title)} disabled={!canMoveDown} onClick={() => onMove(track.id, 1)} className="@max-app-phone/app:w-8">
            <ArrowDown aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
        </span>
      )}
      {onRemove && (
        <MusicIconButton data-action="remove" label={labels.removeFromQueue(track.title)} disabled={!canRemove} onClick={() => onRemove(track.id)} className="@max-app-phone/app:w-8">
          <X aria-hidden="true" strokeWidth={1.8} />
        </MusicIconButton>
      )}
      {onMore && (
        <MusicIconButton label={labels.trackActions(track.title)} aria-haspopup="dialog" onClick={() => onMore(trackId)}>
          <Ellipsis aria-hidden="true" strokeWidth={2.4} />
        </MusicIconButton>
      )}
    </li>
  );
});

export interface TrackListProps extends TrackActions {
  /** Accessible name of the list: a text, or the heading above it. */
  label?: string;
  labelledBy?: string;
  tracks: readonly TrackRowItem[];
  current: CurrentTrack | null;
  labels: TrackListLabels;
}

const stateOf = (id: string, current: CurrentTrack | null) => (current?.id !== id ? 'idle' : current.isPlaying ? 'playing' : 'current');

/** Rows of tracks: a press on a row plays it (or pauses, when it plays now). */
export function TrackList({ label, labelledBy, tracks, current, labels, ...actions }: TrackListProps) {
  return (
    <ol aria-label={label} aria-labelledby={labelledBy} data-motion="nested" className="motion-cascade [--motion-after:70ms]">
      {tracks.map((track, index) => (
        <TrackRow key={track.id} track={track} number={index + 1} state={stateOf(track.id, current)} labels={labels} {...actions} />
      ))}
    </ol>
  );
}

/** The queue: what plays now and before stays in its place, the rest is in the listener's hands (MUS-3). */
export function QueueList({ label, tracks, current, labels, onMove, onRemove, ...actions }: TrackListProps & Required<Pick<TrackActions, 'onMove' | 'onRemove'>>) {
  const list = useRef<HTMLOListElement>(null);
  const touched = useRef<{ id: string; action: 'up' | 'down' | 'remove' } | null>(null);
  const position = tracks.findIndex(({ id }) => id === current?.id);
  const [entered, setEntered] = useState(false);
  const order = useRef<readonly string[]>([]);

  // A row that has been moved slides to its new place, and the ones that made room for it slide too.
  useLayoutEffect(() => {
    const before = order.current;
    order.current = tracks.map(({ id }) => id);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true) return;
    const rows = [...(list.current?.children ?? [])].filter((row) => row instanceof HTMLElement);
    for (const [index, row] of rows.entries()) {
      // Where it was: the place of the row that is there now (a row far from the screen has no height of its own yet).
      const from = rows[before.indexOf(row.dataset['entry']!)];
      if (!from || from === row || row.getBoundingClientRect().top > window.innerHeight) continue;
      row.animate({ translate: [`0 ${from.offsetTop - rows[index]!.offsetTop}px`, '0 0'] }, { duration: durations.layout * 1000, easing: `cubic-bezier(${easings.out.join(', ')})` });
    }
  }, [tracks]);

  // The browser drops the focus of a row that is re-inserted or gone: it goes back to the same control.
  useLayoutEffect(() => {
    const last = touched.current;
    touched.current = null;
    if (!last) return;
    const row = [...(list.current?.children ?? [])].find((item) => item instanceof HTMLElement && item.dataset['entry'] === last.id);
    const control = (action: string) => row?.querySelector<HTMLButtonElement>(`[data-action="${action}"]:not(:disabled)`);
    (control(last.action) ?? control(last.action === 'up' ? 'down' : 'up') ?? row?.querySelector('button'))?.focus();
  });

  return (
    <ol
      ref={list}
      aria-label={label}
      data-motion="nested"
      // Once: a row put elsewhere in the list would come in again.
      onAnimationEnd={({ target, currentTarget }) => target === currentTarget.children[Math.min(currentTarget.children.length, 10) - 1] && setEntered(true)}
      className={cn(!entered && 'motion-cascade [--motion-after:70ms]')}
    >
      {tracks.map((track, index) => (
        <TrackRow
          key={track.id}
          track={track}
          number={index + 1}
          state={stateOf(track.id, current)}
          labels={labels}
          canMoveUp={index > position + 1}
          canMoveDown={index > position && index < tracks.length - 1}
          canRemove={index !== position}
          onMove={(id, step) => {
            touched.current = { id, action: step === -1 ? 'up' : 'down' };
            onMove(id, step);
          }}
          onRemove={(id) => {
            const neighbour = tracks[index + 1] ?? tracks[index - 1];
            touched.current = neighbour ? { id: neighbour.id, action: 'remove' } : null;
            onRemove(id);
          }}
          {...actions}
        />
      ))}
    </ol>
  );
}

/** What stands in the place of a list, or after it: nothing yet, a failure, the way to the next page. */
export function TrackListStatus({ children, action }: { children?: ReactNode; action?: { label: string; onPress: () => void; disabled?: boolean } }) {
  return (
    <div className="flex flex-col items-center gap-4 px-4 py-6 text-center text-glass-dim first:py-[75px]">
      {children}
      {action && (
        <MusicPill disabled={action.disabled} onClick={action.onPress}>
          {action.label}
        </MusicPill>
      )}
    </div>
  );
}

export interface TrackGridProps {
  labelledBy: string;
  tracks: readonly MusicTrackItem[];
  current: CurrentTrack | null;
  labels: Pick<TrackListLabels, 'play' | 'pause'>;
  onPlay: (id: string) => void;
}

/** Covers side by side; on a phone they scroll sideways and stop at a cover. */
export function TrackGrid({ labelledBy, tracks, current, labels, onPlay }: TrackGridProps) {
  return (
    <ul
      aria-labelledby={labelledBy}
      className={cn(
        'motion-cascade grid [--motion-after:90ms] grid-cols-5 gap-[clamp(14px,1.65cqw,28px)]',
        '@max-app-phone/app:-mx-(--app-gutter) @max-app-phone/app:flex @max-app-phone/app:snap-x @max-app-phone/app:snap-mandatory @max-app-phone/app:scroll-pl-(--app-gutter) @max-app-phone/app:overflow-x-auto @max-app-phone/app:px-(--app-gutter) @max-app-phone/app:py-1 @max-app-phone/app:[scrollbar-width:none]',
      )}
    >
      {tracks.map((track) => {
        const playing = current?.id === track.id && current.isPlaying;
        return (
          <li key={track.id} className="min-w-0 @max-app-phone/app:w-[clamp(128px,37cqw,182px)] @max-app-phone/app:shrink-0 @max-app-phone/app:snap-start">
            <button type="button" aria-current={current?.id === track.id ? 'true' : undefined} onClick={() => onPlay(track.id)} className={cn('group/tile block w-full cursor-pointer rounded-[14px] text-left', musicFocus)}>
              <span className="relative block aspect-square overflow-hidden rounded-[14px]">
                <TrackCover track={track} className="size-full rounded-none transition-transform duration-350 group-hover/tile:scale-[1.045]" />
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute right-2.5 bottom-2.5 grid size-10 place-items-center rounded-full bg-primary text-glass-ink transition-opacity duration-200 group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100 [&_svg]:size-[21px]',
                    playing ? 'opacity-100' : 'opacity-0',
                  )}
                >
                  <PlayPause isPlaying={playing} />
                </span>
              </span>
              <span className="sr-only">{playing ? labels.pause : labels.play}:</span>{' '}
              <b className="mt-[11px] mb-px block truncate font-semibold">{track.title}</b>{' '}
              <span className="block truncate text-sm text-glass-dim">{track.artist}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
