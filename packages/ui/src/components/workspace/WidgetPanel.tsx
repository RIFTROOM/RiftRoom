import type { ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../primitives/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../primitives/tooltip';
import type { WorkspacePlacement } from './WorkspaceDock';

export interface WidgetPanelProps {
  placement: WorkspacePlacement;
  /** Heading id, so the region gets its accessible name from the visible title. */
  titleId: string;
  title: string;
  /** Extra header actions (left of expand / collapse). */
  actions?: ReactNode;
  /** Dock → Stage. Shown in dock placements when provided. */
  onExpand?: () => void;
  expandLabel?: string;
  /** Stage → Dock. Shown in the stage placement when provided. */
  onCollapse?: () => void;
  collapseLabel?: string;
  children: ReactNode;
  className?: string;
}

/**
 * Shared chrome of dockable widgets: one surface, one radius, one header rhythm (DESIGN §2.4).
 * The widget root is a container, so its content adapts to the space of its placement.
 */
export function WidgetPanel({
  placement,
  titleId,
  title,
  actions,
  onExpand,
  expandLabel,
  onCollapse,
  collapseLabel,
  children,
  className,
}: WidgetPanelProps) {
  const toggle =
    placement === 'stage'
      ? onCollapse && collapseLabel && { onClick: onCollapse, label: collapseLabel, Icon: Minimize2 }
      : onExpand && expandLabel && { onClick: onExpand, label: expandLabel, Icon: Maximize2 };

  return (
    <section
      aria-labelledby={titleId}
      data-slot="widget"
      data-placement={placement}
      className={cn(
        '@container/widget flex h-full min-h-0 w-full min-w-0 flex-col',
        // D-15: a module page in the main area sits on one soft card; in the context panel the panel
        // itself is the surface, so the widget has no chrome of its own.
        // (px-2 leaves room for the lists' -mx-2 hover rows; the panel adds the rest of the inset.)
        placement === 'stage' ? 'gap-6 rounded-2xl bg-surface-1 p-6 @3xl/widget:p-8' : 'gap-5 px-2',
        // On a narrow (mobile) Workspace the Stage surface goes edge to edge.
        placement === 'stage' && '@max-3xl/workspace:p-4',
        className,
      )}
    >
      <div data-slot="widget-header" className="flex min-w-0 items-center justify-between gap-3">
        <h2 id={titleId} className={cn('min-w-0 truncate font-normal', placement === 'stage' ? 'text-headline' : 'text-title')}>
          {title}
        </h2>
        <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
          {actions}
          {toggle && (
            <TooltipProvider delayDuration={300}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={toggle.label} onClick={toggle.onClick}>
                    <toggle.Icon aria-hidden="true" strokeWidth={1.5} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{toggle.label}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}
