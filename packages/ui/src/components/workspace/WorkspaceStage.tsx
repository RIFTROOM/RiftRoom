import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceStageProps {
  /** Accessible name of the main landmark, e.g. "Головна область". */
  label: string;
  /** Active surface (a widget in `stage` placement or a section). Without it the Stage is empty. */
  children?: ReactNode;
  /** Optional quiet hint for new users in the empty Stage (DESIGN §5.6). */
  emptyState?: ReactNode;
  className?: string;
}

/**
 * The Stage (DESIGN §5.1, §5.6). Transparent: empty, it is an open window onto the Workspace
 * background (the global Infinite Rift — WorkspaceFrame `background`, Stage 4 PR D2.5); with
 * content, the surface brings its own dark-glass panel.
 */
export function WorkspaceStage({ label, children, emptyState, className }: WorkspaceStageProps) {
  const empty = children === undefined || children === null || children === false;
  return (
    <main
      aria-label={label}
      data-slot="workspace-stage"
      data-mode={empty ? 'empty' : 'content'}
      className={cn('relative h-full min-h-0 min-w-0', className)}
    >
      {empty ? (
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
