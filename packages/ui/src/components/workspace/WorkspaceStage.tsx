import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceStageProps {
  /** Accessible name of the main landmark, e.g. "Головна область". */
  label: string;
  /** Active surface (a widget in `stage` placement or a section). Without it the Stage is empty. */
  children?: ReactNode;
  /**
   * What the Stage shows when no module is in it — the Workspace home (the Feed, Stage 4 D2.6).
   * `data-mode="home"`; without it the Stage is `empty`.
   */
  home?: ReactNode;
  /** Optional quiet hint for new users in the empty Stage (DESIGN §5.6). */
  emptyState?: ReactNode;
  className?: string;
}

/**
 * The Stage (DESIGN §5.1, §5.6). Transparent: it paints no background of its own. Its content — a
 * module surface, or the Workspace home (the Feed, Stage 4 D2.6) — brings its own opaque panel;
 * empty, it shows the Workspace backdrop.
 */
export function WorkspaceStage({ label, children, home, emptyState, className }: WorkspaceStageProps) {
  const empty = children === undefined || children === null || children === false;
  const showHome = empty && home !== undefined && home !== null && home !== false;
  return (
    <main
      aria-label={label}
      data-slot="workspace-stage"
      data-mode={showHome ? 'home' : empty ? 'empty' : 'content'}
      className={cn('relative h-full min-h-0 min-w-0', className)}
    >
      {showHome ? (
        <div className="relative h-full min-h-0 min-w-0">{home}</div>
      ) : empty ? (
        emptyState && (
          <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center px-6 text-center text-body text-muted-foreground">
            {emptyState}
          </div>
        )
      ) : (
        <div className="relative h-full min-h-0 min-w-0">{children}</div>
      )}
    </main>
  );
}
