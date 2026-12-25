import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface WorkspaceHeaderProps {
  /** AppBrand, for the phone: elsewhere the sidebar carries it. */
  brand?: ReactNode;
  /** At the left from 45rem: the search. */
  children?: ReactNode;
  /** System actions on the right: notifications, the account. */
  actions?: ReactNode;
  className?: string;
}

/** The row above the page: as high as the header of the Music page. It floats on the backdrop, with no surface of its own. */
export function WorkspaceHeader({ brand, children, actions, className }: WorkspaceHeaderProps) {
  return (
    <header
      data-slot="workspace-header"
      className={cn('flex h-[calc(74px+var(--app-edge))] shrink-0 items-center justify-between gap-3 pt-(--app-edge) @max-app-phone/app:h-[60px] @max-app-phone/app:pt-0', className)}
    >
      {brand && <div className="flex min-w-0 items-center @app-phone/app:hidden">{brand}</div>}
      {children && <div className="min-w-0 flex-1">{children}</div>}
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </header>
  );
}
