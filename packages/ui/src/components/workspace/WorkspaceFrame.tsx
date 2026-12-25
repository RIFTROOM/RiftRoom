import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { glassWidget } from '../shell/glass';

export interface WorkspaceFrameProps {
  /** WorkspaceHeader: search, notifications — above the main content. */
  header?: ReactNode;
  /** NavigationSidebar: floating sidebar, icon rail or tabs by width. */
  navigation: ReactNode;
  /** The context panel (WorkspaceDock): Friends Activity. Shown from 70rem; omit it for none. */
  dock?: ReactNode;
  /** WorkspaceStage: the main content — the Feed (home) or a module page. */
  stage: ReactNode;
  /** PlayerBar: the tab's one player, at the bottom of every page. */
  player?: ReactNode;
  className?: string;
}

/**
 * The app's frame (DESIGN §5, D-18; ADR-0003 §4): floating widgets — the sidebar, the context panel, the player — over the
 * AppBackdrop, with the page between them. It decides HOW the areas look, never WHAT is in them — the Workspace module
 * chooses the slots (the Stage is the main content, the Dock is the context panel).
 *
 * The widgets are placed by the geometry tokens (tokens/glass.css), the same as on the Music page: going from one to the
 * other moves nothing. They follow the width of the frame itself, so it can be reviewed in Storybook at any size:
 *   < 45rem      phone: page · player · tabs
 *   ≥ 45rem      72px icon rail · page · player under both
 *   ≥ 60.625rem  sidebar with labels · page
 *   ≥ 70rem      sidebar · page · context panel
 * On a touch phone the player and the tabs step aside while a text field has focus (the software keyboard is up).
 */
export function WorkspaceFrame({ header, navigation, dock, stage, player, className }: WorkspaceFrameProps) {
  const hasDock = dock !== undefined && dock !== null && dock !== false;
  return (
    <div
      data-slot="workspace-frame"
      className={cn('@container/app relative h-dvh w-full overflow-clip pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] text-foreground', className)}
    >
      <div data-app-frame="" data-dock={hasDock ? 'true' : 'false'} className="group/app relative isolate h-full">
        {navigation}
        <div
          className={cn(
            'absolute top-0 right-0 bottom-(--app-dock) left-[calc(var(--app-side)+var(--app-edge))] flex min-w-0 flex-col px-(--app-gutter)',
            '@app-tight/app:group-data-[dock=true]/app:right-[calc(var(--app-panel)+var(--app-edge))]',
            '@max-app-phone/app:left-0 @max-app-phone/app:pt-[env(safe-area-inset-top,0px)]',
          )}
        >
          {header}
          <div className="min-h-0 flex-1">{stage}</div>
        </div>
        {hasDock && (
          <div className={cn(glassWidget, 'motion-aside absolute top-(--app-edge) right-(--app-edge) bottom-(--app-dock) hidden w-(--app-panel) overflow-hidden @app-tight/app:flex')}>{dock}</div>
        )}
        {player}
      </div>
    </div>
  );
}
