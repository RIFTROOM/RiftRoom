import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceHeaderProps {
  /** Brand (mark + wordmark). */
  brand?: ReactNode;
  /** Optional centre content. */
  children?: ReactNode;
  /** System actions on the right: search, notifications, profile. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Thin, transparent system bar across the whole Workspace (DESIGN D-7, variant A — a prototype
 * until the owner decides). It sits above the Stage, so the Rift light can pass behind it.
 */
export function WorkspaceHeader({ brand, children, actions, className }: WorkspaceHeaderProps) {
  return (
    <header
      data-slot="workspace-header"
      className={cn('flex h-14 min-w-0 items-center justify-between gap-4 px-4 @3xl/workspace:h-16 @3xl/workspace:px-2', className)}
    >
      <div className="flex min-w-0 items-center gap-4">{brand}</div>
      {children && <div className="min-w-0 flex-1">{children}</div>}
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </header>
  );
}
