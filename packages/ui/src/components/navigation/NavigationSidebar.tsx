import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../primitives/tooltip';

export interface NavigationItem {
  id: string;
  /** Visible name: beside the icon in the wide sidebar, tooltip on the compact rail, caption on the mobile bar. */
  label: string;
  icon: LucideIcon;
  /** When set, the item renders a link (via `renderLink` or a plain <a>). */
  href?: string;
  /** Feature not available yet: rendered (not on the mobile bar), but not focusable as an action. */
  disabled?: boolean;
  /** A short note after the label (e.g. "незабаром"): small text in the wide sidebar, part of the accessible name. */
  note?: string;
  /** Small signal dot (e.g. unread). The accessible text goes into `indicatorLabel`. */
  indicator?: boolean;
  indicatorLabel?: string;
}

export interface NavigationProfile {
  name: string;
  initials: string;
  avatarUrl?: string;
  /** Accessible name of the profile control, e.g. "Профіль: Тарас" or "Увійти". */
  label: string;
  /** A short second line in the wide sidebar, e.g. "Увійти". */
  caption?: string;
  /** Renders the profile as a link (through `renderLink`), e.g. to sign-in. */
  href?: string;
  onSelect?: () => void;
}

export interface NavigationLinkRenderProps {
  item: NavigationItem;
  className: string;
  'aria-current'?: 'page';
  /** Omitted when the visible text names the control (WCAG 2.5.3 label in name). */
  'aria-label'?: string;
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

// Three forms, by the width of the WorkspaceFrame (container queries):
//   ≥ 80rem  wide sidebar: icon + label in a row (D-15, Apple-inspired);
//   48–80rem compact rail: icon only, label as tooltip;
//   < 48rem  mobile bottom bar: icon + caption.
const itemClass =
  'relative size-12 rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-surface-1 hover:text-foreground aria-[current=page]:bg-surface-2 aria-[current=page]:text-foreground disabled:text-subtle-foreground [&_svg:not([class*=size-])]:size-5 ' +
  '@7xl/workspace:h-11 @7xl/workspace:w-full @7xl/workspace:justify-start @7xl/workspace:gap-3.5 @7xl/workspace:px-3.5 @7xl/workspace:text-body ' +
  '@max-3xl/workspace:h-14 @max-3xl/workspace:w-16 @max-3xl/workspace:flex-col @max-3xl/workspace:gap-1';

function ItemContent({ item }: { item: NavigationItem }) {
  const Icon = item.icon;
  return (
    <>
      <Icon aria-hidden="true" strokeWidth={1.5} />
      <span className="sr-only @7xl/workspace:not-sr-only @max-3xl/workspace:not-sr-only @max-3xl/workspace:text-[11px] @max-3xl/workspace:leading-none">
        {item.label}
      </span>
      {/* Part of the name everywhere (screen readers, tooltip), visible only in the wide sidebar. */}
      {item.note && <span className="sr-only @7xl/workspace:not-sr-only @7xl/workspace:ml-auto @7xl/workspace:text-caption">{` ${item.note}`}</span>}
      {item.indicator && (
        <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-signal @7xl/workspace:static @7xl/workspace:ml-auto" />
      )}
      {item.indicator && item.indicatorLabel && <span className="sr-only">{item.indicatorLabel}</span>}
    </>
  );
}

function Profile({ profile, renderLink, pinned }: { profile: NavigationProfile; renderLink?: NavigationSidebarProps['renderLink']; pinned: boolean }) {
  const className = cn(
    'flex items-center gap-3 rounded-lg outline-none transition-colors duration-150 hover:bg-surface-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    '@7xl/workspace:w-full @7xl/workspace:px-2 @7xl/workspace:py-2',
    '@max-3xl/workspace:hidden',
  );
  const content = (
    <>
      {/* Named by text, never aria-label, so the name always contains what is visible (WCAG 2.5.3):
          the label alone on the compact rail, name + caption in the wide sidebar. */}
      <span className="sr-only @7xl/workspace:hidden">{profile.label}</span>
      <Avatar aria-hidden="true" className="size-9">
        {profile.avatarUrl && <AvatarImage src={profile.avatarUrl} alt="" />}
        <AvatarFallback className="bg-surface-2 text-caption text-foreground">{profile.initials}</AvatarFallback>
      </Avatar>
      <span className="hidden min-w-0 flex-col text-left @7xl/workspace:flex">
        <span className="truncate text-body text-foreground">{profile.name}</span>
        {profile.caption && <span className="truncate text-caption text-muted-foreground">{profile.caption}</span>}
      </span>
    </>
  );
  const item: NavigationItem = { id: 'profile', label: profile.label, icon: (() => null) as unknown as LucideIcon, href: profile.href };
  const control =
    profile.href && renderLink ? (
      renderLink({ item, className, 'data-nav-item': '', onKeyDown: moveFocus, children: content })
    ) : profile.href ? (
      <a href={profile.href} className={className} data-nav-item="" onKeyDown={moveFocus}>
        {content}
      </a>
    ) : (
      <button type="button" data-nav-item="" onKeyDown={moveFocus} onClick={profile.onSelect} className={className}>
        {content}
      </button>
    );
  return <div className={cn('w-full border-t pt-4 @max-3xl/workspace:hidden', pinned && 'mt-auto', '@7xl/workspace:px-0 flex justify-center @7xl/workspace:block')}>{control}</div>;
}

function NavItem({
  item,
  active,
  onNavigate,
  renderLink,
  tooltipContainer,
}: {
  item: NavigationItem;
  active: boolean;
  onNavigate?: (id: string) => void;
  renderLink?: NavigationSidebarProps['renderLink'];
  tooltipContainer: HTMLElement | null;
}) {
  const current = active ? ('page' as const) : undefined;
  // With a note the visible text names the control ("Пошук незабаром"); an aria-label would hide the
  // note from the name (WCAG 2.5.3 label in name).
  const name = item.note ? `${item.label} ${item.note}` : item.label;
  const ariaLabel = item.note ? undefined : item.label;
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
        'aria-label': name,
        'data-nav-item': '',
        onKeyDown: moveFocus,
        children: content,
      })
    ) : (
      <a href={item.href} className={className} aria-current={current} aria-label={name} data-nav-item="" onKeyDown={moveFocus}>
        {content}
      </a>
    );
  } else {
    control = (
      <Button
        variant="ghost"
        size="icon"
        className={itemClass}
        aria-label={ariaLabel}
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
    // Not-yet-available sections stay off the crowded mobile bar.
    <li className={cn('flex @7xl/workspace:w-full', item.disabled && '@max-3xl/workspace:hidden')}>
      <Tooltip>
        <TooltipTrigger asChild>{control}</TooltipTrigger>
        {/* Only the compact rail needs it (the label is visible on the wide sidebar and the mobile bar).
            Portalled into the <nav>, not <body>: the container queries below match only inside the
            WorkspaceFrame (Stage 4.7 — from <body> the tooltip duplicated visible labels and, on a
            phone, covered the neighbouring item). */}
        <TooltipContent container={tooltipContainer} side="right" sideOffset={8} className="@max-3xl/workspace:hidden @7xl/workspace:hidden">
          {name}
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
 * Global navigation (DESIGN §5, §7; D-15 app shell). Presentational: what is active and what happens
 * on selection comes from props; no router, no store. A full sidebar with labels in a wide
 * WorkspaceFrame, an icon rail in a medium one, a bottom bar below 48rem (DESIGN D-9 proposal).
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
  const [navElement, setNavElement] = useState<HTMLElement | null>(null);
  return (
    <TooltipProvider delayDuration={300}>
      <nav
        ref={setNavElement}
        aria-label={label}
        data-slot="navigation-sidebar"
        className={cn(
          'flex h-full w-full flex-col items-center gap-1 border-r bg-sidebar px-3 py-5',
          '@7xl/workspace:items-stretch @7xl/workspace:px-4',
          '@max-3xl/workspace:h-auto @max-3xl/workspace:flex-row @max-3xl/workspace:justify-around @max-3xl/workspace:border-t @max-3xl/workspace:border-r-0 @max-3xl/workspace:px-2 @max-3xl/workspace:py-1',
          // The mobile bar reaches the bottom edge; its items stay above the home indicator (Stage 4.7).
          '@max-3xl/workspace:pb-[max(0.25rem,env(safe-area-inset-bottom))]',
          className,
        )}
      >
        {brand && <div className="mb-6 flex h-10 items-center justify-center @7xl/workspace:justify-start @7xl/workspace:px-3.5 @max-3xl/workspace:hidden">{brand}</div>}
        <ul className="flex flex-col items-center gap-1 @7xl/workspace:items-stretch @max-3xl/workspace:flex-1 @max-3xl/workspace:flex-row @max-3xl/workspace:justify-around">
          {items.map((item) => (
            <NavItem key={item.id} item={item} active={item.id === activeId} onNavigate={onNavigate} renderLink={renderLink} tooltipContainer={navElement} />
          ))}
        </ul>
        {footerItems.length > 0 && (
          <ul className="mt-auto flex flex-col items-center gap-1 @7xl/workspace:items-stretch @max-3xl/workspace:hidden">
            {footerItems.map((item) => (
              <NavItem key={item.id} item={item} active={item.id === activeId} onNavigate={onNavigate} renderLink={renderLink} tooltipContainer={navElement} />
            ))}
          </ul>
        )}
        {profile && <Profile profile={profile} renderLink={renderLink} pinned={footerItems.length === 0} />}
      </nav>
    </TooltipProvider>
  );
}
