import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceFrameProps {
  /**
   * Optional decorative full-frame background under every area: no pointer events, hidden from
   * assistive technology, never remounted when the areas change. The app shell (D-15) uses none —
   * the legacy Infinite Rift background of Stage 4 PR D2.5 is switched off.
   */
  background?: ReactNode;
  /** Top bar above the main content and the context panel: search, notifications. */
  header?: ReactNode;
  /** Global navigation (NavigationSidebar): sidebar, icon rail or bottom bar by width. */
  navigation: ReactNode;
  /** The context panel (WorkspaceDock): Now Playing etc. Shown from 64rem; omit it for none. */
  dock?: ReactNode;
  /** WorkspaceStage: the main content — the Feed (home) or a module page. */
  stage: ReactNode;
  /** Compact control while the context panel is not shown (< 64rem), e.g. MusicMiniPlayer. */
  miniPlayer?: ReactNode;
  className?: string;
}

/**
 * The app shell (DESIGN §5, D-15 — Apple-inspired; ADR-0003 §4): Sidebar · main content · context
 * panel. It decides HOW the areas look, never WHAT is in them — the Workspace module chooses the
 * slots (the Stage is the main content, the Dock is the context panel).
 *
 * Responsive behaviour uses container queries on the frame itself, so it adapts to the space it is
 * given (and can be reviewed in Storybook at any size):
 *   < 48rem   mobile: top bar · main · mini player · bottom navigation
 *   ≥ 48rem   72px icon rail · main (top bar above it) · mini player under it; no context panel
 *   ≥ 64rem   72px rail · main · 300px context panel
 *   ≥ 80rem   248px sidebar with labels · main · 320–360px context panel
 * Without `dock` the context panel column is not there at all (the main area takes the width).
 * On a touch phone the mini player and the bottom navigation step aside while a text field has focus
 * (the software keyboard is up) — see `globals.css`.
 */
export function WorkspaceFrame({ background, header, navigation, dock, stage, miniPlayer, className }: WorkspaceFrameProps) {
  const hasDock = dock !== undefined && dock !== null && dock !== false;
  return (
    <div
      data-slot="workspace-frame"
      // Safe areas (Stage 4.7; index.html has viewport-fit=cover): the frame keeps clear of the notch
      // and rounded corners; at the bottom only from 48rem — below, the bottom navigation pads itself so
      // its surface still reaches the screen edge under the home indicator.
      className={cn(
        '@container/workspace relative isolate h-dvh w-full overflow-hidden bg-background text-foreground',
        'pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] @3xl/workspace:pb-[env(safe-area-inset-bottom)]',
        className,
      )}
    >
      {background && (
        <div
          aria-hidden="true"
          data-slot="workspace-background"
          // Its own compositing layer with strict containment: rasterised once, only blended under the
          // interface — a click in a panel never repaints it.
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden [contain:strict] will-change-transform"
        >
          {background}
        </div>
      )}
      <div
        data-dock={hasDock ? 'true' : 'false'}
        className={cn(
          'group/frame relative z-10 grid h-full',
          // Mobile: one column.
          "grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto_auto] [grid-template-areas:'header'_'stage'_'mini'_'nav']",
          // Tablet: icon rail · main; the mini player under the main area.
          "@3xl/workspace:grid-cols-[72px_minmax(0,1fr)] @3xl/workspace:grid-rows-[auto_minmax(0,1fr)_auto] @3xl/workspace:[grid-template-areas:'nav_header'_'nav_stage'_'nav_mini']",
          // Laptop / desktop: rail or sidebar · main · context panel (when there is one).
          "@5xl/workspace:grid-rows-[auto_minmax(0,1fr)] @5xl/workspace:data-[dock=true]:grid-cols-[72px_minmax(0,1fr)_300px] @5xl/workspace:data-[dock=true]:[grid-template-areas:'nav_header_header'_'nav_stage_dock'] @5xl/workspace:data-[dock=false]:[grid-template-areas:'nav_header'_'nav_stage']",
          '@7xl/workspace:data-[dock=true]:grid-cols-[248px_minmax(0,1fr)_clamp(320px,22cqw,360px)] @7xl/workspace:data-[dock=false]:grid-cols-[248px_minmax(0,1fr)]',
        )}
      >
        {header && <div className="min-w-0 [grid-area:header]">{header}</div>}
        <div data-slot="workspace-navigation" className="min-h-0 min-w-0 [grid-area:nav]">
          {navigation}
        </div>
        {hasDock && (
          <div className="hidden min-h-0 min-w-0 border-l [grid-area:dock] @5xl/workspace:flex">{dock}</div>
        )}
        <div className="min-h-0 min-w-0 px-4 pb-4 [grid-area:stage] @3xl/workspace:px-6 @3xl/workspace:pb-6 @7xl/workspace:px-10">{stage}</div>
        {miniPlayer && (
          <div data-slot="workspace-mini-player" className="min-w-0 [grid-area:mini] @5xl/workspace:hidden">
            {miniPlayer}
          </div>
        )}
      </div>
    </div>
  );
}
