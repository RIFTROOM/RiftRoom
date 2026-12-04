import { Children, type ReactNode } from 'react';
import { MotionConfig, motion } from 'motion/react';
import { cn } from '../../lib/utils';
import { transitions } from '../../motion/tokens';

/** Where a dockable module is shown (ADR-0003 §1, DESIGN §5.2). */
export type WorkspacePlacement = 'dock-shared' | 'dock-full' | 'stage';

export interface WorkspaceDockProps {
  /** Accessible name of the landmark, e.g. "Віджети" (DESIGN §6). */
  label: string;
  /** WorkspaceDockItem elements in the fixed dock order (Chat on top, Music below). */
  children: ReactNode;
  className?: string;
}

export interface WorkspaceDockItemProps {
  /**
   * `flexible` takes the remaining height (Chat), `natural` keeps its content height (Music) —
   * DESIGN D-5 proposal. With a single item the Dock is "full" and the item fills it either way.
   */
  size?: 'flexible' | 'natural';
  children: ReactNode;
  className?: string;
}

export function WorkspaceDockItem({ size = 'flexible', children, className }: WorkspaceDockItemProps) {
  return (
    <motion.div
      layout
      data-slot="workspace-dock-item"
      data-size={size}
      className={cn(
        'flex min-h-0 min-w-0 flex-col',
        'data-[size=flexible]:flex-1 data-[size=natural]:shrink-0',
        'group-data-[layout=full]/dock:flex-1',
        className,
      )}
    >
      {children}
    </motion.div>
  );
}

/**
 * The Dock — in the app shell (D-15) the context panel on the right (DESIGN §5): a vertical stack of widgets. It only lays them out — `shared` with two
 * items, `full` with one. Which widgets are in the Dock is decided by the Workspace module.
 * Layout changes animate with the motion tokens and respect prefers-reduced-motion.
 */
export function WorkspaceDock({ label, children, className }: WorkspaceDockProps) {
  const layout = Children.count(children) > 1 ? 'shared' : 'full';
  return (
    <MotionConfig reducedMotion="user" transition={transitions.layout}>
      <aside
        aria-label={label}
        data-slot="workspace-dock"
        data-layout={layout}
        className={cn('group/dock flex h-full min-h-0 w-full min-w-0 flex-col gap-8 overflow-y-auto px-4 py-6', className)}
      >
        {children}
      </aside>
    </MotionConfig>
  );
}
