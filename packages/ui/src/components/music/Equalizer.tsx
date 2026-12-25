import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Switch } from '../../primitives/switch';
import { MusicIconButton, musicFocus, musicPill, MusicSlider, MusicPill } from './controls';
import { drawEqualizer, heightToLevel, levelToShare, LIMIT_DB, MAX_BARS, PLOT } from './equalizer-graph';

export interface EqualizerBand {
  id: string;
  /** Under the graph, e.g. "2.4k". */
  caption: string;
  /** Accessible name, e.g. "2400 Гц". */
  label: string;
  /** −12…12 dB. */
  value: number;
}

export interface EqualizerLabels {
  title: string;
  processing: string;
  preset: string;
  customPreset: string;
  reset: string;
  spectrum: string;
  processingOff: string;
  compensation: (db: number) => string;
  level: (db: number) => string;
}

export interface EqualizerProps {
  labels: EqualizerLabels;
  enabled: boolean;
  bands: readonly EqualizerBand[];
  /** dB per arrow key. */
  step: number;
  presets: readonly { id: string; label: string }[];
  /** null — the listener's own setting. */
  preset: string | null;
  compensationDb: number;
  /** Something sounds: the spectrum is alive. */
  playing: boolean;
  /** Fills the levels of the moment; false — there is nothing to show. */
  readSpectrum: (levels: Float32Array) => boolean;
  /** Said when nothing can be heard of these settings here. */
  note?: string;
  onEnabled: (enabled: boolean) => void;
  onBand: (index: number, value: number) => void;
  onPreset: (preset: string) => void;
  onReset: () => void;
}

export const musicPanel = 'rounded-[20px] border border-music-line bg-music-panel p-[25px] @max-music-rail/music:p-[18px] @max-music-phone/music:p-[15px]';
const heading = 'text-xl leading-[1.12] font-bold tracking-[-0.04em] @max-music-phone/music:text-lg';

/** One handle of the graph: a vertical slider. The arrows change it by a step, Home and a double press put it back to 0. */
function BandHandle({ band, index, count, step, labels, onBand }: { band: EqualizerBand; index: number; count: number; step: number; labels: EqualizerLabels; onBand: EqualizerProps['onBand'] }) {
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const graph = event.currentTarget.parentElement!.getBoundingClientRect();
    onBand(index, heightToLevel(event.clientY - graph.top, graph.height));
  };
  const press = (event: KeyboardEvent) => {
    const change = { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 3, PageDown: -3 }[event.key];
    if (change === undefined && event.key !== 'Home') return;
    event.preventDefault();
    onBand(index, change === undefined ? 0 : band.value + change);
  };
  return (
    <div
      // A native range cannot be a point of a curve that is dragged up and down over the picture.
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="slider"
      tabIndex={0}
      aria-label={band.label}
      aria-orientation="vertical"
      aria-valuemin={-LIMIT_DB}
      aria-valuemax={LIMIT_DB}
      aria-valuenow={band.value}
      aria-valuetext={labels.level(band.value)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.focus();
        drag(event);
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && drag(event)}
      onDoubleClick={() => onBand(index, 0)}
      onKeyDown={press}
      style={{
        left: `calc(${PLOT.left}px + (100% - ${PLOT.left + PLOT.right}px) * ${index / (count - 1)})`,
        top: `calc(${PLOT.top}px + (100% - ${PLOT.top + PLOT.bottom}px) * ${levelToShare(band.value)})`,
      }}
      className={cn('group/node absolute grid size-10 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize touch-none place-items-center rounded-full', musicFocus)}
    >
      <span aria-hidden="true" className="size-3 rounded-full border-2 border-primary bg-[#d0e9ff] shadow-[0_0_15px_#82beff88] group-hover/node:bg-[#507dbe] group-focus/node:bg-[#507dbe]" />
      <span aria-hidden="true" className="pointer-events-none absolute -top-4 w-[66px] rounded-[5px] bg-[#080d1d] text-center text-xs leading-5 opacity-0 group-hover/node:opacity-100 group-focus/node:opacity-100">
        {labels.level(band.value)}
      </span>
    </div>
  );
}

/** Six bands over the live spectrum of what sounds now. */
export function Equalizer({ labels, enabled, bands, step, presets, preset, compensationDb, playing, readSpectrum, note, onEnabled, onBand, onPreset, onReset }: EqualizerProps) {
  const titleId = useId();
  const canvas = useRef<HTMLCanvasElement>(null);
  const levels = useRef<Float32Array | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    const values = bands.map(({ value }) => value);
    // A picture that never stands still: not for those who asked for less motion.
    const alive = playing && !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true);
    const draw = () => {
      levels.current ??= new Float32Array(MAX_BARS);
      drawEqualizer(element, { bands: values, enabled, levels: alive && readSpectrum(levels.current) ? levels.current : null });
    };
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    if (alive) loop();
    else draw();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw);
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [bands, enabled, playing, readSpectrum]);

  return (
    <section aria-labelledby={titleId} className={musicPanel}>
      <div className="flex items-center justify-between gap-3 @max-music-phone/music:flex-wrap">
        <div className="flex items-center gap-3">
          <h4 id={titleId} className={heading}>
            {labels.title}
          </h4>
          <Switch
            aria-label={labels.processing}
            checked={enabled}
            onCheckedChange={onEnabled}
            className={cn(
              'h-[25px]! w-[43px]! cursor-pointer border-0 px-[3px] data-[state=checked]:bg-primary data-[state=unchecked]:bg-[#ffffff29]! focus-visible:ring-0 focus-visible:ring-offset-0',
              '[&_[data-slot=switch-thumb]]:size-[19px]! [&_[data-slot=switch-thumb]]:bg-primary! [&_[data-slot=switch-thumb]]:data-[state=checked]:translate-x-[18px]! [&_[data-slot=switch-thumb]]:data-[state=checked]:bg-music-ink!',
              musicFocus,
            )}
          />
        </div>
        <div className="flex items-center gap-3">
          <select
            aria-label={labels.preset}
            value={preset ?? ''}
            onChange={(event) => onPreset(event.target.value)}
            className={cn(
              musicPill({ variant: 'chip' }),
              'appearance-none bg-[#242932] bg-[url("data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2016%2016%27%3E%3Cpath%20d=%27m4%206%204%204%204-4%27%20fill=%27none%27%20stroke=%27white%27%20stroke-width=%271.5%27/%3E%3C/svg%3E")] bg-size-[16px] bg-position-[right_12px_center] bg-no-repeat pr-9! hover:bg-[#2b313c] [&_option]:bg-[#22252d]',
            )}
          >
            <option value="" disabled>
              {labels.customPreset}
            </option>
            {presets.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <MusicIconButton label={labels.reset} onClick={onReset}>
            <RotateCcw aria-hidden="true" strokeWidth={1.8} />
          </MusicIconButton>
        </div>
      </div>

      <div data-slot="equalizer-graph" className="relative mt-4 h-[clamp(190px,28vh,330px)] text-xs text-[#bcc6d3] select-none @max-music-phone/music:-mx-2 @max-music-phone/music:mt-[13px] @max-music-phone/music:h-[210px]">
        <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
        <div aria-hidden="true">
          {[12, 6, 0, -6, -12].map((db) => (
            <span key={db} className="absolute left-0 -translate-y-1/2" style={{ top: `calc(${PLOT.top}px + (100% - ${PLOT.top + PLOT.bottom}px) * ${levelToShare(db)})` }}>
              {db > 0 ? `+${db}` : db}
            </span>
          ))}
          {bands.map(({ id, caption }, index) => (
            <span key={id} className="absolute bottom-1.5 -translate-x-1/2" style={{ left: `calc(${PLOT.left}px + (100% - ${PLOT.left + PLOT.right}px) * ${index / (bands.length - 1)})` }}>
              {caption}
            </span>
          ))}
        </div>
        {bands.map((band, index) => (
          <BandHandle key={band.id} band={band} index={index} count={bands.length} step={step} labels={labels} onBand={onBand} />
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 text-[13px] font-medium text-music-dim @max-music-phone/music:text-xs">
        <span>{enabled ? labels.spectrum : labels.processingOff}</span>
        <span>{labels.compensation(compensationDb)}</span>
      </div>
      {note && <p className="mt-3 text-[13px] text-music-dim">{note}</p>}
    </section>
  );
}

export interface SoundEffectsProps {
  labels: { title: string; amount: string };
  effects: readonly { id: string; label: string }[];
  effect: string;
  /** 0–100. */
  amount: number;
  onEffect: (effect: string) => void;
  onAmount: (amount: number) => void;
}

/** One effect at a time, and how strong it is. */
export function SoundEffects({ labels, effects, effect, amount, onEffect, onAmount }: SoundEffectsProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn(musicPanel, 'mt-5')}>
      <div className="flex items-center justify-between gap-3 @max-music-phone/music:flex-wrap">
        <h4 id={titleId} className={heading}>
          {labels.title}
        </h4>
        <div className="flex items-center gap-3 text-[13px] font-medium text-music-dim">
          <MusicSlider aria-label={labels.amount} aria-valuetext={`${amount}%`} value={[amount]} max={100} step={1} onValueChange={([value]) => value !== undefined && onAmount(value)} className="w-[140px] @max-music-phone/music:w-[104px]" />
          <span aria-hidden="true" className="w-9 text-right tabular-nums">
            {amount}%
          </span>
        </div>
      </div>
      <div className="mt-[18px] flex flex-wrap gap-2.5 @max-music-phone/music:gap-[7px]">
        {effects.map(({ id, label }) => (
          <MusicPill key={id} aria-pressed={id === effect} onClick={() => onEffect(id)}>
            {label}
          </MusicPill>
        ))}
      </div>
    </section>
  );
}
