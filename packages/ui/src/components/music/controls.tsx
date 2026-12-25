import type { ComponentProps, MouseEvent, ReactNode } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';
import { Slider } from '../../primitives/slider';

/** The one focus indicator of the Music page: visible on any cover. */
export const musicFocus = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-music-focus';

const press = 'transition-[color,background-color,scale,opacity] duration-160 active:scale-97 disabled:pointer-events-none disabled:opacity-40';

export interface MusicIconButtonProps extends Omit<ComponentProps<'button'>, 'aria-label' | 'title'> {
  label: string;
  /** A switch: on or off. */
  pressed?: boolean;
}

/** Round icon button: 36 px, hit from 44 px under a finger. */
export function MusicIconButton({ label, pressed, className, children, ...props }: MusicIconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        'relative inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-music-dim pointer-coarse:before:absolute pointer-coarse:before:-inset-1 [&_svg]:size-[21px]',
        'hover:bg-music-soft hover:text-primary aria-pressed:bg-music-active aria-pressed:text-primary',
        press,
        musicFocus,
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export const musicPill = cva(
  cn('inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-full px-4.5 text-sm font-semibold whitespace-nowrap [&_svg]:size-[21px]', press, musicFocus),
  {
    variants: {
      variant: {
        primary: 'bg-primary text-music-ink hover:bg-music-primary-hover',
        chip: 'border border-music-line bg-music-control text-music-foreground hover:bg-music-soft aria-pressed:border-transparent aria-pressed:bg-primary aria-pressed:text-music-ink @max-music-phone/music:px-3.5',
      },
    },
    defaultVariants: { variant: 'chip' },
  },
);

export function MusicPill({ variant, className, ...props }: ComponentProps<'button'> & VariantProps<typeof musicPill>) {
  return <button type="button" className={cn(musicPill({ variant }), className)} {...props} />;
}

/** Where the sections of the Music page live: real addresses, opened by the app's router. */
export interface MusicLinks {
  hrefOf: (view: string) => string;
  open: (view: string) => void;
}

/** A link to a section. A plain press goes through the router; "open in a new tab" stays the browser's. */
export function MusicViewLink({ view, links, onClick, children, ...props }: { view: string; links: MusicLinks } & Omit<ComponentProps<'a'>, 'href'>) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    links.open(view);
  };
  return (
    <a href={links.hrefOf(view)} onClick={follow} {...props}>
      {children}
    </a>
  );
}

/** A thin white line with a small thumb: position, volume, strength of an effect. The thumb is hit from 27 px around. */
export function MusicSlider({ className, ...props }: ComponentProps<typeof Slider>) {
  return (
    <Slider
      className={cn(
        'h-4 min-w-0 cursor-pointer',
        '[&_[data-slot=slider-track]]:h-1! [&_[data-slot=slider-track]]:bg-music-track [&_[data-slot=slider-range]]:bg-primary',
        '[&_[data-slot=slider-thumb]]:relative [&_[data-slot=slider-thumb]]:size-[11px] [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:bg-primary [&_[data-slot=slider-thumb]]:after:absolute [&_[data-slot=slider-thumb]]:after:-inset-2',
        '[&_[data-slot=slider-thumb]]:focus-visible:ring-0 [&_[data-slot=slider-thumb]]:focus-visible:ring-offset-0 [&_[data-slot=slider-thumb]]:focus-visible:outline-2 [&_[data-slot=slider-thumb]]:focus-visible:outline-offset-2 [&_[data-slot=slider-thumb]]:focus-visible:outline-music-focus',
        className,
      )}
      {...props}
    />
  );
}

/** Heading of a view with its actions; `actions` go to the right. */
export function MusicViewHeader({ id, title, actions }: { id?: string; title: string; actions?: ReactNode }) {
  return (
    <div className="mt-3.5 mb-6 flex min-w-0 items-center justify-between gap-3 @max-music-phone/music:mt-3 @max-music-phone/music:mb-5">
      <h3
        id={id}
        tabIndex={-1}
        data-slot="music-view-title"
        className="min-w-0 text-[34px] leading-[1.12] font-bold tracking-[-0.04em] [overflow-wrap:anywhere] outline-none @max-music-phone/music:text-[28px]"
      >
        {title}
      </h3>
      {actions && <div className="flex shrink-0 items-center gap-3 @max-music-phone/music:gap-1.5">{actions}</div>}
    </div>
  );
}
