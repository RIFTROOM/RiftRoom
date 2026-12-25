import type { ReactNode, Ref } from 'react';
import { cn } from '../../lib/utils';

export interface MusicShellProps {
  /** Accessible name of the main landmark. */
  label: string;
  /** The page's own name, for screen readers. */
  title: string;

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
 * The frame of the Music page (DESIGN D-17): floating widgets over the AppBackdrop. The page scrolls between them; the
 * widgets are placed by the geometry tokens (tokens/glass.css), the same as in the WorkspaceFrame, which follow the width
 * of the shell itself, not of the window.
 */
export function MusicShell({ label, title, sidebar, search, appNavigation, account, player, tabs, immersive = false, scrollRef, children }: MusicShellProps) {
  return (
    <div data-slot="music-shell" className="@container/app relative isolate h-dvh w-full overflow-hidden">
      <div data-slot="music-frame" data-app-frame="" data-immersive={immersive} className="group/app relative isolate h-full tracking-[-0.02em] text-glass-foreground">

        <div className="contents group-data-[immersive=true]/app:hidden">{sidebar}</div>
        {/*
         * Not positioned on purpose: the global navigation inside the header is placed against the frame, over the
         * sidebar, and must neither scroll nor be clipped here.
         */}
        <div
          ref={scrollRef}
          data-slot="scroll-area-viewport"
          tabIndex={-1}
          className={cn(
            'ml-[calc(var(--app-side)+var(--app-edge))] h-[calc(100%-var(--app-dock))] overflow-x-hidden overflow-y-auto outline-none [overflow-anchor:none] [scrollbar-color:#ffffff30_transparent] [scrollbar-width:thin]',
            'group-data-[immersive=true]/app:ml-0 @max-app-phone/app:ml-0',
          )}
        >
          <div className="mx-auto max-w-[1500px] px-(--app-gutter) pb-[34px] group-data-[immersive=true]/app:max-w-none group-data-[immersive=true]/app:pt-5">
            <header
              className={cn(
                'flex h-[calc(74px+var(--app-edge))] items-center justify-between gap-3 pt-(--app-edge) group-data-[immersive=true]/app:hidden',
                '@max-app-phone/app:h-[calc(68px+env(safe-area-inset-top,0px))] @max-app-phone/app:gap-1.5 @max-app-phone/app:pt-[env(safe-area-inset-top,0px)]',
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
                    'absolute bottom-(--app-dock) left-(--app-edge) z-20 w-(--app-side) px-[13px] pb-2 [&_ul]:border-t [&_ul]:border-glass-line [&_ul]:pt-2',
                    '@max-app-rail/app:[&_ul]:flex-col',
                    '@max-app-phone/app:static @max-app-phone/app:w-auto @max-app-phone/app:p-0 @max-app-phone/app:[&_ul]:flex-row @max-app-phone/app:[&_ul]:border-0 @max-app-phone/app:[&_ul]:p-0 @max-app-phone/app:[&_li[data-active=true]]:hidden',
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
