import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { musicFocus } from './controls';
import { TrackCover, type MusicTrackItem } from './TrackCover';

/** The cover — or the text in its place — with the name of the track and its actions, in the middle of the page. */
export function NowPlayingView({ track, note, text, children }: { track: MusicTrackItem; note?: string; text?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100dvh-var(--app-dock)-140px)] flex-col items-center justify-center gap-4 text-center @max-app-phone/app:gap-[13px]">
      {note && <p className="text-sm text-glass-dim">{note}</p>}
      {text ?? <TrackCover key={track.id} track={track} eager className="motion-zoom aspect-square w-[min(55vh,77cqw,540px)] rounded-[20px] shadow-[0_25px_80px_#0006] @max-app-phone/app:w-[min(40vh,78cqw)]" />}
      {/* `relative`: over the shadow of the cover. */}
      <div className="relative max-w-full">
        <h4 className="text-2xl leading-[1.12] font-bold tracking-[-0.04em] [overflow-wrap:anywhere] @max-app-phone/app:text-[21px]">{track.title}</h4>
        <p className="mt-0.5 text-sm text-glass-dim">{track.artist}</p>
        {track.attribution && <p className="mt-1 text-xs [overflow-wrap:anywhere] text-glass-dim">{track.attribution}</p>}
      </div>
      <div className="flex items-center gap-3 @max-app-phone/app:flex-wrap @max-app-phone/app:justify-center @max-app-phone/app:gap-[5px]">{children}</div>
    </div>
  );
}

export interface LyricsTextProps {
  /** Accessible name of the scrolled text. */
  label: string;
  lines: readonly { startMs: number | null; text: string }[];
  /** The line that is sung now; −1 — none. */
  current: number;
  onLine: (startMs: number) => void;
}

/** The text of a track. With times: the current line is white and in the middle, a press on a line plays from it. */
export function LyricsText({ label, lines, current, onLine }: LyricsTextProps) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const container = box.current;
    const line = container?.children[current];
    if (!container || !(line instanceof HTMLElement)) return;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
    container.scrollTo?.({ top: line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2, behavior: calm ? 'instant' : 'smooth' });
  }, [current]);

  const verse = 'mx-auto my-4 block max-w-full text-[clamp(23px,3cqw,42px)] leading-[1.25] font-bold tracking-[-0.035em] [overflow-wrap:anywhere] transition-colors duration-160 @max-app-phone/app:my-3.5';
  return (
    <section
      ref={box}
      aria-label={label}
      // Lines without times are not controls: the text itself is scrolled with the keyboard (WCAG 2.1.1).
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={cn(
        'relative max-h-[51vh] w-full overflow-y-auto rounded-xl px-2 py-[16vh] [mask-image:linear-gradient(transparent,#000_25%,#000_75%,transparent)] [scrollbar-width:none] focus-visible:[mask-image:none] @max-app-phone/app:max-h-[40vh]',
        musicFocus,
      )}
    >
      {lines.map(({ startMs, text }, index) =>
        startMs === null || text === '' ? (
          <p key={index} className={cn(verse, 'min-h-[0.6em]', startMs === null ? 'text-primary' : 'text-glass-verse')}>
            {text}
          </p>
        ) : (
          <button
            key={index}
            type="button"
            aria-current={index === current ? 'true' : undefined}
            onClick={() => onLine(startMs)}
            className={cn(verse, 'cursor-pointer rounded-lg text-glass-verse hover:text-primary aria-[current=true]:text-primary', musicFocus)}
          >
            {text}
          </button>
        ),
      )}
    </section>
  );
}
