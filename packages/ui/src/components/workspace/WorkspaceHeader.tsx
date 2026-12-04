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
 * The top bar of the app shell (D-15): above the main content and the context panel — brand on the
 * mobile frame only (the sidebar carries it elsewhere), search in the middle, actions on the right.
 */
export function WorkspaceHeader({ brand, children, actions, className }: WorkspaceHeaderProps) {
  return (
    <header
      data-slot="workspace-header"
      className={cn('flex h-14 min-w-0 items-center justify-between gap-4 px-4 @3xl/workspace:h-16 @3xl/workspace:px-6 @7xl/workspace:px-10', className)}
    >
      {brand && <div className="flex min-w-0 items-center gap-4 @3xl/workspace:hidden">{brand}</div>}
      {children && <div className="min-w-0 flex-1">{children}</div>}
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </header>
  );
}
