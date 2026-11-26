import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceFrameProps {
  /** Optional full-width system bar (DESIGN D-7, variant A). */
  header?: ReactNode;
  /** Global navigation (NavigationSidebar). Becomes the bottom bar in a narrow frame. */
  navigation: ReactNode;
  /** WorkspaceDock with widgets. Not shown in a narrow (mobile) frame — one surface at a time. */
  dock?: ReactNode;
  /** WorkspaceStage: the active surface or the empty space with the Rift. */
  stage: ReactNode;
  /** Mobile-only slot above the bottom navigation (e.g. MusicMiniPlayer). */
  miniPlayer?: ReactNode;
  className?: string;
}

/**
 * Pure layout of the Dynamic Workspace (DESIGN §5, ADR-0003 §4): Sidebar · Dock · Stage on one
 * continuous black background. It decides HOW the areas look, never WHAT is in them — the
 * Workspace application layer (Stage 4) chooses the slots.
 *
 * Responsive behaviour uses container queries on the frame itself, so it adapts to the space it
 * is given (and can be reviewed in Storybook at any size):
 *   < 48rem  mobile (proposal, DESIGN D-9): header · stage · mini player · bottom navigation
 *   ≥ 48rem  tablet: 64px rail · 300px Dock · Stage
 *   ≥ 64rem  72px rail · 320px Dock · Stage
 *   ≥ 80rem  72px rail · 340–400px Dock · Stage (DESIGN §7)
 */
export function WorkspaceFrame({ header, navigation, dock, stage, miniPlayer, className }: WorkspaceFrameProps) {
  return (
    <div
      data-slot="workspace-frame"
      className={cn('@container/workspace relative isolate h-dvh w-full overflow-hidden bg-background text-foreground', className)}
    >
      <div
        data-header={header ? 'true' : 'false'}
        className={cn(
          // Geometry shared with WorkspaceStage (the Rift bleeds to the frame edges and behind the header).
          '[--workspace-gutter:0px] [--workspace-header:0px] data-[header=true]:[--workspace-header:3.5rem]',
          '@3xl/workspace:[--workspace-gutter:1.25rem] @3xl/workspace:data-[header=true]:[--workspace-header:4rem]',
          // Mobile: one column.
          "grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto_auto] [grid-template-areas:'header'_'stage'_'mini'_'nav']",
          // Tablet / desktop: rail · Dock · Stage.
          "@3xl/workspace:grid-cols-[64px_300px_minmax(0,1fr)] @3xl/workspace:grid-rows-[auto_minmax(0,1fr)] @3xl/workspace:gap-x-5 @3xl/workspace:px-5 @3xl/workspace:pb-5 @3xl/workspace:[grid-template-areas:'header_header_header'_'nav_dock_stage']",
          '@5xl/workspace:grid-cols-[72px_320px_minmax(0,1fr)]',
          '@7xl/workspace:grid-cols-[72px_clamp(340px,26cqw,400px)_minmax(0,1fr)]',
          !header && '@3xl/workspace:pt-5',
        )}
      >
        {header && <div className="relative z-10 min-w-0 [grid-area:header]">{header}</div>}
        <div className="relative z-10 min-h-0 min-w-0 [grid-area:nav] @3xl/workspace:flex @3xl/workspace:justify-center">
          {navigation}
        </div>
        {dock && (
          <div className="relative z-10 hidden min-h-0 min-w-0 [grid-area:dock] @3xl/workspace:flex">{dock}</div>
        )}
        <div className="relative min-h-0 min-w-0 [grid-area:stage]">{stage}</div>
        {miniPlayer && <div className="relative z-10 min-w-0 [grid-area:mini] @3xl/workspace:hidden">{miniPlayer}</div>}
      </div>
    </div>
  );
}
