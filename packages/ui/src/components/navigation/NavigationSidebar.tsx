import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '../../primitives/avatar';
import { Button } from '../../primitives/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../primitives/tooltip';
import { ActivePlate } from '../shell/ActivePlate';
import { glassWidget } from '../shell/glass';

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

// Three forms, by the width of the app's frame (container queries):
//   ≥ 60.625rem  sidebar: icon + label in a row;
//   45–60.625rem compact rail: icon only, label as tooltip;
//   < 45rem      phone tabs: icon + caption.
const itemClass =
  'relative h-11 w-full justify-start gap-[13px] rounded-[11px] px-[13px] text-[15px] font-normal text-[#cdcdd3] transition-colors duration-160 hover:bg-glass-soft hover:text-primary aria-[current=page]:bg-transparent aria-[current=page]:text-primary disabled:text-subtle-foreground disabled:opacity-100 [&_svg:not([class*=size-])]:size-[21px] ' +
  '@max-app-tight/app:text-sm @max-app-rail/app:justify-center @max-app-rail/app:gap-0 @max-app-rail/app:px-0 ' +
  '@max-app-phone/app:h-full @max-app-phone/app:min-w-16 @max-app-phone/app:flex-col @max-app-phone/app:gap-[3px] @max-app-phone/app:rounded-xl @max-app-phone/app:text-xs @max-app-phone/app:hover:bg-transparent';

function ItemContent({ item }: { item: NavigationItem }) {
  const Icon = item.icon;
  return (
    <>
      <Icon aria-hidden="true" strokeWidth={1.8} />
      <span className="truncate @max-app-rail/app:sr-only @max-app-phone/app:not-sr-only">{item.label}</span>
      {/* Part of the name everywhere (screen readers, tooltip), visible only where it fits. */}
      {item.note && <span className="-mr-2 -ml-3 grow text-right text-[10.5px] tracking-tight @max-app-tight/app:sr-only">{` ${item.note}`}</span>}
      {item.indicator && (
        <span aria-hidden="true" className="ml-auto size-1.5 rounded-full bg-signal @max-app-rail/app:absolute @max-app-rail/app:top-2.5 @max-app-rail/app:right-2.5" />
      )}
      {item.indicator && item.indicatorLabel && <span className="sr-only">{item.indicatorLabel}</span>}
    </>
  );
}

function Profile({ profile, renderLink, pinned }: { profile: NavigationProfile; renderLink?: NavigationSidebarProps['renderLink']; pinned: boolean }) {
  const className = cn(
    'flex w-full items-center gap-3 rounded-[11px] px-2 py-2 transition-colors duration-160 outline-none hover:bg-glass-soft focus-visible:ring-2 focus-visible:ring-ring',
    '@max-app-rail/app:w-auto',
  );
  const content = (
    <>
      {/* Named by text, never aria-label, so the name always contains what is visible (WCAG 2.5.3):
          the label alone on the compact rail, name + caption in the wide sidebar. */}
      <span className="hidden @max-app-rail/app:sr-only @max-app-rail/app:block">{profile.label}</span>
      <Avatar aria-hidden="true" className="size-9">
        {profile.avatarUrl && <AvatarImage src={profile.avatarUrl} alt="" />}
        <AvatarFallback className="bg-surface-3 text-caption text-foreground">{profile.initials}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col text-left @max-app-rail/app:hidden">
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
  return <div className={cn('flex w-full justify-center border-t border-glass-line pt-3 @max-app-phone/app:hidden', pinned && 'mt-auto')}>{control}</div>;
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
      'inline-flex items-center outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
    <li className={cn('flex w-full @max-app-phone/app:h-full @max-app-phone/app:w-auto', item.disabled && '@max-app-phone/app:hidden')}>
      <Tooltip>
        <TooltipTrigger asChild>{control}</TooltipTrigger>
        {/* Only the compact rail needs it (the label is visible on the wide sidebar and the mobile bar).
            Portalled into the <nav>, not <body>: the container queries below match only inside the
            app's frame (Stage 4.7 — from <body> the tooltip duplicated visible labels and, on a
            phone, covered the neighbouring item). */}
        <TooltipContent container={tooltipContainer} side="right" sideOffset={8} className="hidden border-glass-widget-line bg-popover @max-app-rail/app:block @max-app-phone/app:hidden">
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
 * Global navigation (DESIGN §5, §7, D-18): a floating widget placed by the frame's geometry tokens. Presentational: what is
 * active and what happens on selection comes from props; no router, no store. A sidebar with labels in a wide frame, an
 * icon rail in a medium one, tabs under the player on a phone.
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
          glassWidget,
          'absolute top-(--app-edge) bottom-(--app-dock) left-(--app-edge) z-10 flex w-(--app-side) flex-col px-[13px] pb-3 @max-app-tight/app:px-2.5',
          '@max-app-phone/app:inset-x-(--app-edge) @max-app-phone/app:top-auto @max-app-phone/app:bottom-(--app-bottom) @max-app-phone/app:h-(--app-tabs) @max-app-phone/app:w-auto @max-app-phone/app:rounded-[18px] @max-app-phone/app:bg-[#121215a6] @max-app-phone/app:px-2 @max-app-phone/app:pb-0',
          className,
        )}
      >
        {brand && <div className="my-3 flex h-[50px] shrink-0 items-center px-3.5 @max-app-rail/app:justify-center @max-app-rail/app:px-0 @max-app-phone/app:hidden">{brand}</div>}
        <div className="relative -mx-1 min-h-0 flex-1 overflow-y-auto px-1 py-0.5 [scrollbar-width:none] @max-app-phone/app:h-full @max-app-phone/app:overflow-visible @max-app-phone/app:py-1.5">
          <ActivePlate />
          <ul className="motion-cascade flex flex-col gap-[3px] [--motion-step:24ms] @max-app-phone/app:h-full @max-app-phone/app:flex-row @max-app-phone/app:justify-evenly">
            {items.map((item) => (
              <NavItem key={item.id} item={item} active={item.id === activeId} onNavigate={onNavigate} renderLink={renderLink} tooltipContainer={navElement} />
            ))}
          </ul>
        </div>
        {footerItems.length > 0 && (
          <ul className="mt-auto flex flex-col gap-[3px] @max-app-phone/app:hidden">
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
