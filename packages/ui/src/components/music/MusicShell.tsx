import type { ReactNode, Ref } from 'react';
import { cn } from '../../lib/utils';
import { MusicBackdrop } from './MusicBackdrop';

/** A floating translucent widget: the sidebar, the player, the phone's section bar. */
export const musicWidget =
  'rounded-(--music-radius-widget) border border-music-widget-line bg-music-widget shadow-(--music-shadow-widget) backdrop-blur-(--music-blur-widget) backdrop-saturate-116';

export interface MusicShellProps {
  /** Accessible name of the main landmark. */
  label: string;
  /** The page's own name, for screen readers. */
  title: string;
  coverUrl: string | null;
  /** MusicSidebar; from 45rem. */
  sidebar: ReactNode;
  /** At the left of the header: MusicSearch. */
  search: ReactNode;
  /** The app's own navigation: at the foot of the sidebar, on a phone — in the header. */
  appNavigation?: ReactNode;
  /** At the right of the header: the account, a notice. */
  account?: ReactNode;
  /** PlayerBar; none — there is nobody to play for. */
  player?: ReactNode;
  /** MusicTabs; below 45rem. */
  tabs: ReactNode;
  /** The cover or the text alone: no sidebar and no header. */
  immersive?: boolean;
  scrollRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/**
 * The frame of the Music page (DESIGN D-17): floating widgets over the blurred cover of the current track. The page
 * scrolls between them; the widgets are placed by the geometry tokens (tokens/music.css), which follow the width of the
 * shell itself, not of the window.
 */
export function MusicShell({ label, title, coverUrl, sidebar, search, appNavigation, account, player, tabs, immersive = false, scrollRef, children }: MusicShellProps) {
  return (
    <div data-slot="music-shell" className="@container/music relative isolate h-dvh w-full overflow-hidden bg-(--music-base)">
      <div data-slot="music-frame" data-immersive={immersive} className="group/music relative isolate h-full tracking-[-0.02em] text-music-foreground">
        <MusicBackdrop coverUrl={coverUrl} />
        <div className="contents group-data-[immersive=true]/music:hidden">{sidebar}</div>
        {/*
         * Not positioned on purpose: the global navigation inside the header is placed against the frame, over the
         * sidebar, and must neither scroll nor be clipped here.
         */}
        <div
          ref={scrollRef}
          data-slot="scroll-area-viewport"
          tabIndex={-1}
          className={cn(
            'ml-[calc(var(--music-side)+var(--music-edge))] h-[calc(100%-var(--music-dock))] overflow-x-hidden overflow-y-auto outline-none [overflow-anchor:none] [scrollbar-color:#ffffff30_transparent] [scrollbar-width:thin]',
            'group-data-[immersive=true]/music:ml-0 @max-music-phone/music:ml-0',
          )}
        >
          <div className="mx-auto max-w-[1500px] px-(--music-gutter) pb-[34px] group-data-[immersive=true]/music:max-w-none group-data-[immersive=true]/music:pt-5">
            <header
              className={cn(
                'flex h-[calc(74px+var(--music-edge))] items-center justify-between gap-3 pt-(--music-edge) group-data-[immersive=true]/music:hidden',
                '@max-music-phone/music:h-[calc(68px+env(safe-area-inset-top,0px))] @max-music-phone/music:gap-1.5 @max-music-phone/music:pt-[env(safe-area-inset-top,0px)]',
              )}
            >
              {search}
              {/*
               * One navigation, two places: a screen reader must not meet it twice. On the 72 px rail it is a column; on a
               * phone the current section is left out — the tabs below say where we are.
               */}
              {appNavigation && (
                <div
                  className={cn(
                    'absolute bottom-(--music-dock) left-(--music-edge) z-20 w-(--music-side) px-[13px] pb-2 [&_ul]:border-t [&_ul]:border-music-line [&_ul]:pt-2',
                    '@max-music-rail/music:[&_ul]:flex-col',
                    '@max-music-phone/music:static @max-music-phone/music:w-auto @max-music-phone/music:p-0 @max-music-phone/music:[&_ul]:flex-row @max-music-phone/music:[&_ul]:border-0 @max-music-phone/music:[&_ul]:p-0 @max-music-phone/music:[&_li[data-active=true]]:hidden',
                  )}
                >
                  {appNavigation}
                </div>
              )}
              {account && <div className="flex shrink-0 items-center gap-3">{account}</div>}
            </header>
            {/* `relative`: visually hidden labels are absolute; they scroll with the page instead of stretching the frame. */}
            <main aria-label={label} data-slot="workspace-stage" data-mode="content" className="relative">
              <h2 tabIndex={-1} className="sr-only">
                {title}
              </h2>
              {children}
            </main>
          </div>
        </div>
        {player}
        {tabs}
      </div>
    </div>
  );
}
