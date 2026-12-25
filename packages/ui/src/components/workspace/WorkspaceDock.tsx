import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

/** The content of the context panel on the right (DESIGN §5): its own landmark, scrolling on its own. */
export function WorkspaceDock({ label, children, className }: { /** Accessible name of the landmark, e.g. "Віджети" (DESIGN §6). */ label: string; children: ReactNode; className?: string }) {
  return (
    <aside aria-label={label} data-slot="workspace-dock" className={cn('flex h-full min-h-0 w-full min-w-0 flex-col gap-8 overflow-y-auto px-3 py-5 [scrollbar-width:thin]', className)}>
      {children}
    </aside>
  );
}
