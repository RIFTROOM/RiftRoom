import type { KeyboardEvent, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../primitives/tooltip';

export interface NavigationItem {
  id: string;
  /** Visible name: tooltip on desktop, caption on the mobile bar, accessible name everywhere. */
  label: string;
  icon: LucideIcon;
  /** When set, the item renders a link (via `renderLink` or a plain <a>). */
  href?: string;
  /** Feature not available yet: rendered, but not focusable as an action. */
  disabled?: boolean;
  /** Small signal dot (e.g. unread). The accessible text goes into `indicatorLabel`. */
  indicator?: boolean;
  indicatorLabel?: string;
}

export interface NavigationProfile {
  name: string;
  initials: string;
  avatarUrl?: string;
  /** Accessible name of the profile button, e.g. "Профіль: Тарас". */
  label: string;
  onSelect?: () => void;
}

export interface NavigationLinkRenderProps {
  item: NavigationItem;
  className: string;
  'aria-current'?: 'page';
  'aria-label': string;
  /** Arrow-key navigation between items; the app's link must forward both. */
  'data-nav-item': '';
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  children: ReactNode;
}

export interface NavigationSidebarProps {
  /** Accessible name of the landmark, e.g. "Основна навігація". */
  label: string;
  items: readonly NavigationItem[];
  /** Secondary items pinned to the bottom (settings). Hidden on the compact mobile bar. */
  footerItems?: readonly NavigationItem[];
  activeId?: string;
  onNavigate?: (id: string) => void;
  /** Router-agnostic links: the app passes its own <Link>. Without it, items with `href` render <a>. */
  renderLink?: (props: NavigationLinkRenderProps) => ReactNode;
  /** Brand mark slot (top). Hidden on the compact mobile bar. */
  brand?: ReactNode;
  profile?: NavigationProfile;
  className?: string;
}

const itemClass =
  'relative size-12 rounded-xl text-muted-foreground transition-colors duration-150 hover:bg-surface-2 hover:text-foreground aria-[current=page]:bg-surface-3 aria-[current=page]:text-foreground [&_svg:not([class*=size-])]:size-5 ' +
  // Compact mobile bar (inside a WorkspaceFrame narrower than 48rem): icon + caption.
  '@max-3xl/workspace:h-14 @max-3xl/workspace:w-16 @max-3xl/workspace:flex-col @max-3xl/workspace:gap-1';

function ItemContent({ item }: { item: NavigationItem }) {
  const Icon = item.icon;
  return (
    <>
      <Icon aria-hidden="true" strokeWidth={1.5} />
      <span className="sr-only @max-3xl/workspace:not-sr-only @max-3xl/workspace:text-[11px] @max-3xl/workspace:leading-none">
        {item.label}
      </span>
      {item.indicator && (
        <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-signal" />
      )}
      {item.indicator && item.indicatorLabel && <span className="sr-only">{item.indicatorLabel}</span>}
    </>
  );
}

function NavItem({
  item,
  active,
  onNavigate,
  renderLink,
}: {
  item: NavigationItem;
  active: boolean;
  onNavigate?: (id: string) => void;
  renderLink?: NavigationSidebarProps['renderLink'];
}) {
  const current = active ? ('page' as const) : undefined;
  const content = <ItemContent item={item} />;

  let control: ReactNode;
  if (item.href && !item.disabled) {
    const className = cn(
      'inline-flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      itemClass,
    );
    control = renderLink ? (
      renderLink({
        item,
        className,
        'aria-current': current,
        'aria-label': item.label,
        'data-nav-item': '',
        onKeyDown: moveFocus,
        children: content,
      })
    ) : (
      <a href={item.href} className={className} aria-current={current} aria-label={item.label} data-nav-item="" onKeyDown={moveFocus}>
        {content}
      </a>
    );
  } else {
    control = (
      <Button
        variant="ghost"
        size="icon"
        className={itemClass}
        aria-label={item.label}
        aria-current={current}
        disabled={item.disabled}
        data-nav-item=""
        onKeyDown={moveFocus}
        onClick={() => onNavigate?.(item.id)}
      >
        {content}
      </Button>
    );
  }

  return (
    <li className="flex">
      <Tooltip>
        <TooltipTrigger asChild>{control}</TooltipTrigger>
        <TooltipContent side="right" sideOffset={8} className="@max-3xl/workspace:hidden">
          {item.label}
        </TooltipContent>
      </Tooltip>
    </li>
  );
}

/** Arrow keys move focus between enabled items (Tab still visits every item in order). */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const keys = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const nav = event.currentTarget.closest('[data-slot="navigation-sidebar"]');
  if (!nav) return;
  const items = [...nav.querySelectorAll<HTMLElement>('[data-nav-item]')].filter(
    (element) => !element.hasAttribute('disabled') && (element.checkVisibility?.() ?? true),
  );
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index === -1) return;
  event.preventDefault();
  const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (index + (forward ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}

/**
 * Global navigation rail (DESIGN §5, §7). Presentational: what is active and what happens on
 * selection comes from props; no router, no store. Inside a WorkspaceFrame narrower than 48rem it
 * turns into a bottom bar (proposal for the mobile scenario, DESIGN D-9).
 */
export function NavigationSidebar({
  label,
  items,
  footerItems = [],
  activeId,
  onNavigate,
  renderLink,
  brand,
  profile,
  className,
}: NavigationSidebarProps) {
  return (
    <TooltipProvider delayDuration={300}>
      <nav
        aria-label={label}
        data-slot="navigation-sidebar"
        className={cn(
          'flex h-full w-[72px] flex-col items-center gap-2 rounded-xl border bg-surface-1/60 py-3',
          '@max-3xl/workspace:h-auto @max-3xl/workspace:w-full @max-3xl/workspace:flex-row @max-3xl/workspace:justify-around @max-3xl/workspace:rounded-none @max-3xl/workspace:border-x-0 @max-3xl/workspace:border-b-0 @max-3xl/workspace:bg-background @max-3xl/workspace:px-2 @max-3xl/workspace:py-1',
          className,
        )}
      >
        {brand && <div className="mb-3 flex h-12 items-center justify-center @max-3xl/workspace:hidden">{brand}</div>}
        <ul className="flex flex-col items-center gap-2 @max-3xl/workspace:flex-1 @max-3xl/workspace:flex-row @max-3xl/workspace:justify-around">
          {items.map((item) => (
            <NavItem key={item.id} item={item} active={item.id === activeId} onNavigate={onNavigate} renderLink={renderLink} />
          ))}
        </ul>
        <ul className="mt-auto flex flex-col items-center gap-2 @max-3xl/workspace:hidden">
          {footerItems.map((item) => (
            <NavItem key={item.id} item={item} active={item.id === activeId} onNavigate={onNavigate} renderLink={renderLink} />
          ))}
        </ul>
        {profile && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-nav-item=""
                onKeyDown={moveFocus}
                onClick={profile.onSelect}
                className="mt-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background @max-3xl/workspace:mt-0"
              >
                {/* Name via text, not aria-label, so the visible initials never contradict it (WCAG 2.5.3). */}
                <span className="sr-only">{profile.label}</span>
                <Avatar aria-hidden="true" className="size-9">
                  {profile.avatarUrl && <AvatarImage src={profile.avatarUrl} alt="" />}
                  <AvatarFallback className="bg-surface-3 text-caption text-foreground">{profile.initials}</AvatarFallback>
                </Avatar>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8} className="@max-3xl/workspace:hidden">
              {profile.name}
            </TooltipContent>
          </Tooltip>
        )}
      </nav>
    </TooltipProvider>
  );
}
