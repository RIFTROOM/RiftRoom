import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceStageProps {
  /** Accessible name of the main landmark, e.g. "Головна область". */
  label: string;
  /** Active surface (a widget in `stage` placement or a section). Without it the Stage is empty. */
  children?: ReactNode;
  /** Empty-state visual: the Rift hero (PR C). Decorative, rendered behind everything, edge to edge. */
  rift?: ReactNode;
  /** Optional quiet hint under the Rift for new users (DESIGN §5.6). */
  emptyState?: ReactNode;
  className?: string;
}

/**
 * The Stage (DESIGN §5.1, §5.6). Empty: a black space with the `rift` slot bleeding to the frame
 * edges (no card, no frame around it). Content: the surface only — the Rift is not rendered, so it
 * never sits under text.
 */
export function WorkspaceStage({ label, children, rift, emptyState, className }: WorkspaceStageProps) {
  const empty = children === undefined || children === null || children === false;
  return (
    <main
      aria-label={label}
      data-slot="workspace-stage"
      data-mode={empty ? 'empty' : 'content'}
      className={cn('relative h-full min-h-0 min-w-0', className)}
    >
      {empty ? (
        <>
          {rift && (
            <div
              aria-hidden="true"
              data-slot="workspace-stage-rift"
              className="pointer-events-none absolute z-0 bottom-[calc(-1*var(--workspace-gutter,0px))] left-0 right-[calc(-1*var(--workspace-gutter,0px))] top-[calc(-1*(var(--workspace-header,0px)+var(--workspace-gutter,0px)))] overflow-hidden bg-stage"
            >
              {rift}
            </div>
          )}
          {emptyState && (
            <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center px-6 text-center text-body text-muted-foreground">
              {emptyState}
            </div>
          )}
        </>
      ) : (
        <div className="relative h-full min-h-0 min-w-0">{children}</div>
      )}
    </main>
  );
}
