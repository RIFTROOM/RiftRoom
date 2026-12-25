import { useState, type ReactNode } from 'react';
import { AudioLines, ListMusic, Maximize2, MicVocal, Repeat, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { useChanged } from '../../lib/use-changed';
import { cn } from '../../lib/utils';
import { LikeHeart, PlayPause } from '../shell/icons';
import { musicFocus, MusicIconButton, MusicSlider } from './controls';
import { glassWidget } from '../shell/glass';
import { TrackCover, type MusicTrackItem } from './TrackCover';

export interface PlayerLabels {
  /** Accessible name of the region. */
  player: string;
  nothingPlaying: string;
  play: string;
  pause: string;
  previous: string;
  next: string;
  shuffle: string;
  repeat: string;
  like: string;
  position: string;
  /** e.g. (position, duration) => `${position} з ${duration}` */
  positionValue: (position: string, duration: string) => string;
  volume: string;
  mute: string;
  unmute: string;
  lyrics: string;
  queue: string;
  sound: string;
  expand: string;
}

export interface PlayerScrubberProps {
  labels: Pick<PlayerLabels, 'position' | 'positionValue'>;
  /** 0–100. */
  progress: number;
  positionLabel: string;
  durationLabel: string;
  /** Percent per arrow key and drag step. */
  step?: number;
  /** Not given — there is nothing to seek in. */
  onSeek?: (progress: number) => void;
}

/** The position of the track: the only part of the player that moves several times a second. */
export function PlayerScrubber({ labels, progress, positionLabel, durationLabel, step = 0.1, onSeek }: PlayerScrubberProps) {
  // While the thumb is dragged it follows the pointer; the seek itself is one, at the end.
  const [dragged, setDragged] = useState<number | null>(null);
  const time = 'w-9 shrink-0 text-[13px] text-[#c5c6ce] tabular-nums @max-app-phone/app:sr-only';
  return (
    <div className="mt-1.5 flex items-center gap-3 @max-app-phone/app:absolute @max-app-phone/app:inset-x-[17px] @max-app-phone/app:-bottom-2 @max-app-phone/app:m-0">
      <span aria-hidden="true" className={cn(time, 'text-right')}>
        {positionLabel}
      </span>
      <MusicSlider
        aria-label={labels.position}
        aria-valuetext={labels.positionValue(positionLabel, durationLabel)}
        value={[dragged ?? progress]}
        max={100}
        step={step}
        disabled={!onSeek}
        onValueChange={([value]) => value !== undefined && setDragged(value)}
        // Dragged back to where it was: the slider reports no commit, so the pointer's end lets go too.
        onLostPointerCapture={() => setDragged(null)}
        onValueCommit={([value]) => {
          setDragged(null);
          if (value !== undefined) onSeek?.(value);
        }}
        className="flex-1 @max-app-phone/app:[&_[data-slot=slider-thumb]]:size-1.5 @max-app-phone/app:[&_[data-slot=slider-track]]:h-[3px]!"
      />
      <span aria-hidden="true" className={time}>
        {durationLabel}
      </span>
    </div>
  );
}

/** What the buttons on the right open; the open one closes on the next press. */
export type PlayerPanel = 'lyrics' | 'queue' | 'sound' | 'now';

export interface PlayerBarProps {
  labels: PlayerLabels;
  track: MusicTrackItem | null;
  isPlaying: boolean;
  liked: boolean;
  shuffled: boolean;
  repeat: boolean;
  /** 0–100. */
  volume: number;
  hasNext: boolean;
  /** PlayerScrubber. */
  scrubber: ReactNode;
  /** Why there is no sound: over the bar until it is gone, and announced. */
  notice?: string;
  openPanel: PlayerPanel | null;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onPanel: (panel: PlayerPanel) => void;
}

/** On and off is a dot under the icon: the row of the transport stays calm. */
const toggle = 'aria-pressed:bg-transparent aria-pressed:after:absolute aria-pressed:after:bottom-0 aria-pressed:after:size-1 aria-pressed:after:rounded-full aria-pressed:after:bg-primary';
const PANELS = [
  { panel: 'lyrics', icon: MicVocal },
  { panel: 'queue', icon: ListMusic },
  { panel: 'sound', icon: SlidersHorizontal },
] as const;

/**
 * The floating player at the bottom of every page: the track, the transport, and the ways to its text, queue and
 * sound. Presentational — every control is a callback to the tab's one player.
 */
export function PlayerBar(props: PlayerBarProps) {
  const { labels, track, isPlaying, volume, notice, openPanel } = props;
  const none = track === null;
  // Another track comes in; the one that is there when a page opens does not.
  const anotherTrack = useChanged(track?.id);
  return (
    <section
      aria-label={labels.player}
      data-slot="music-player"
      className={cn(
        glassWidget,
        'absolute inset-x-(--app-edge) bottom-(--app-bottom) z-10 grid h-(--app-bar) grid-cols-[minmax(0,1fr)_minmax(240px,1.45fr)_minmax(0,1fr)] items-center gap-6 bg-glass-widget-strong px-[26px]',
        '@max-app-tight/app:grid-cols-[1fr_1.2fr_1fr] @max-app-tight/app:gap-3 @max-app-tight/app:px-4',
        '@max-app-rail/app:grid-cols-[minmax(0,1fr)_1.4fr_156px]',
        '@max-app-phone/app:bottom-[calc(var(--app-bottom)+var(--app-tabs)+var(--app-gap))] @max-app-phone/app:flex @max-app-phone/app:justify-between @max-app-phone/app:gap-0 @max-app-phone/app:rounded-[18px] @max-app-phone/app:px-3 @max-app-phone/app:pb-1',
      )}
    >
      {notice && (
        <p role="alert" className="motion-rise absolute bottom-[calc(100%+10px)] left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-3xl bg-[#eeeeee] px-5 py-2.5 text-center text-sm text-[#111111]">
          {notice}
        </p>
      )}
      <div className="flex min-w-0 items-center gap-3 @max-app-tight/app:gap-1 @max-app-phone/app:flex-1">
        <button type="button" disabled={none} onClick={() => props.onPanel('now')} className={cn('flex min-w-0 cursor-pointer items-center gap-3 rounded-xl text-left disabled:cursor-default', musicFocus)}>
          <TrackCover key={track?.id} track={track} className={cn('size-[58px] rounded-[9px] @max-app-rail/app:size-[46px] @max-app-phone/app:size-[43px]', anotherTrack && 'motion-zoom')} />
          {track ? (
            <>
              {/* The name is the action plus the visible text, so voice control matches what is seen (WCAG 2.5.3). */}
              <span className="sr-only">{labels.expand}:</span>{' '}
              <span key={track.id} className={cn('min-w-0', anotherTrack && 'motion-rise')}>
                <b className="block truncate text-[15px] font-semibold @max-app-phone/app:text-sm">{track.title}</b>{' '}
                <span className="block truncate text-sm text-glass-dim @max-app-phone/app:text-[13px]">{track.artist}</span>
              </span>
            </>
          ) : (
            <span className="truncate text-sm text-glass-dim">{labels.nothingPlaying}</span>
          )}
        </button>
        {track && (
          <MusicIconButton label={labels.like} pressed={props.liked} onClick={props.onToggleLike} className="@max-app-phone/app:hidden">
            <LikeHeart key={track.id} liked={props.liked} />
          </MusicIconButton>
        )}
      </div>

      <div className="min-w-0 @max-app-phone/app:shrink-0">
        <div className="flex items-center justify-center gap-[15px] @max-app-phone/app:gap-1">
          <MusicIconButton label={labels.shuffle} pressed={props.shuffled} onClick={props.onToggleShuffle} className={cn(toggle, '@max-app-phone/app:hidden')}>
            <Shuffle aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
          <MusicIconButton label={labels.previous} disabled={none} onClick={props.onPrevious}>
            <SkipBack aria-hidden="true" fill="currentColor" strokeWidth={1.8} />
          </MusicIconButton>
          <MusicIconButton label={isPlaying ? labels.pause : labels.play} disabled={none} onClick={props.onTogglePlay} className="size-[39px] bg-primary text-glass-ink hover:bg-glass-primary-hover hover:text-glass-ink">
            <PlayPause isPlaying={isPlaying} />
          </MusicIconButton>
          <MusicIconButton label={labels.next} disabled={!props.hasNext} onClick={props.onNext}>
            <SkipForward aria-hidden="true" fill="currentColor" strokeWidth={1.8} />
          </MusicIconButton>
          <MusicIconButton label={labels.repeat} pressed={props.repeat} onClick={props.onToggleRepeat} className={cn(toggle, '@max-app-phone/app:hidden')}>
            <Repeat aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
        </div>
        {props.scrubber}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-[5px] @max-app-tight/app:gap-0 @max-app-phone/app:hidden">
        {PANELS.map(({ panel, icon: Icon }) => (
          <MusicIconButton key={panel} label={labels[panel]} pressed={openPanel === panel} onClick={() => props.onPanel(panel)}>
            <Icon aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
        ))}
        <MusicIconButton label={volume === 0 ? labels.unmute : labels.mute} onClick={props.onToggleMute} className="@max-app-rail/app:hidden">
          {volume === 0 ? <VolumeX aria-hidden="true" strokeWidth={1.8} /> : <Volume2 aria-hidden="true" strokeWidth={1.8} />}
        </MusicIconButton>
        <MusicSlider
          aria-label={labels.volume}
          aria-valuetext={`${Math.round(volume)}%`}
          value={[volume]}
          max={100}
          step={1}
          onValueChange={([value]) => value !== undefined && props.onVolume(value)}
          className="w-[clamp(62px,6cqw,105px)] shrink-0 @max-app-tight/app:w-[65px] @max-app-rail/app:hidden"
        />
        <MusicIconButton label={labels.expand} pressed={openPanel === 'now'} disabled={none} onClick={() => props.onPanel('now')} className="ml-2">
          {openPanel === 'now' ? <AudioLines aria-hidden="true" strokeWidth={1.8} /> : <Maximize2 aria-hidden="true" strokeWidth={1.8} />}
        </MusicIconButton>
      </div>
    </section>
  );
}
