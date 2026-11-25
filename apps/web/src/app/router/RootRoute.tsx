import { useEffect, useState } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';
import { isRouteHandle } from './route-handle';

/**
 * Shell of every route. Keeps routing accessible in a single-page app:
 * - the document title follows the route;
 * - after a client-side navigation (not on first load) the new `<main>` receives focus and the
 *   route name is announced, so screen-reader and keyboard users know the page changed.
 */
export function RootRoute() {
  const location = useLocation();
  const matches = useMatches();
  const [initialKey] = useState(location.key);
  const title = matches.map((match) => match.handle).filter(isRouteHandle).at(-1)?.title;
  const navigated = location.key !== initialKey;
  // Changes on every client-side navigation; null on the first load (focus stays where the browser puts it).
  const navigationKey = navigated ? location.key : null;

  useEffect(() => {
    document.title = title ? `${title} · RIFTROOM` : 'RIFTROOM';
  }, [title]);

  useEffect(() => {
    if (!navigationKey) return;
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  }, [navigationKey]);

  return (
    <>
      <Outlet />
      <output aria-live="polite" aria-atomic="true" className="sr-only" data-testid="route-announcer">
        {navigated && title ? `Сторінка: ${title}` : ''}
      </output>
    </>
  );
}
