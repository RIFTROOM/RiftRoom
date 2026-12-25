import type { KeyboardEvent, ReactNode } from 'react';
import type { NavigationItem, NavigationLinkRenderProps } from './NavigationSidebar';

export interface NavigationStripProps {
  /** Accessible name of the landmark — the same as of the NavigationSidebar it stands for. */
  label: string;
  /** Sections with an address; the rest have no place here. */
  items: readonly NavigationItem[];
  activeId?: string;
  renderLink: (props: NavigationLinkRenderProps) => ReactNode;
}

/**
 * Global navigation for a page that brings its own frame (the Music page): icons only, in the place the page gives it.
 * Arrow keys work as in the NavigationSidebar.
 */
export function NavigationStrip({ label, items, activeId, renderLink }: NavigationStripProps) {
  return (
    <nav aria-label={label} data-slot="navigation-strip">
      <ul className="flex items-center justify-around">
        {items
          .filter((item) => item.href !== undefined && !item.disabled)
          .map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.id} data-active={item.id === activeId} className="flex">
                {renderLink({
                  item,
                  className:
                    'inline-flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-foreground/10 aria-[current=page]:text-foreground',
                  'aria-current': item.id === activeId ? 'page' : undefined,
                  'aria-label': item.label,
                  'data-nav-item': '',
                  onKeyDown: moveFocus,
                  children: <Icon aria-hidden="true" strokeWidth={1.8} className="size-[21px]" />,
                })}
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  const nav = event.currentTarget.closest('[data-slot="navigation-strip"]');
  if (step === undefined || !nav) return;
  const items = [...nav.querySelectorAll<HTMLElement>('[data-nav-item]')].filter((element) => element.checkVisibility?.() ?? true);
  event.preventDefault();
  items[(items.indexOf(event.currentTarget) + step + items.length) % items.length]?.focus();
}
