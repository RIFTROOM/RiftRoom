import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';
import { isRouteHandle } from './route-handle';

/**
 * Shell of every route. Keeps routing accessible in a single-page app:
 * - the document title follows the route;
 * - when the surface changes after a client-side navigation (not on first load), the new
 *   `<main>` receives focus and the change is announced. Moving within one surface (another
 *   conversation in the open chat) keeps focus where the user is.
 */
export function RootRoute() {
  const location = useLocation();
  const matches = useMatches();
  const [initialKey] = useState(location.key);
  const leaf = matches.at(-1);
  const handle = matches.map((match) => match.handle).filter(isRouteHandle).at(-1);
  const title = handle?.title;
  const surface = handle?.surface ?? leaf?.id ?? '';
  const navigated = location.key !== initialKey;
  const previousSurface = useRef(surface);

  useEffect(() => {
    document.title = title ? `${title} · RIFTROOM` : 'RIFTROOM';
  }, [title]);

  useEffect(() => {
    if (previousSurface.current === surface) return;
    previousSurface.current = surface;
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  }, [surface]);

  const announcement = handle?.announcement ?? (title ? `Сторінка: ${title}` : '');
  return (
    <>
      <Outlet />
      <output aria-live="polite" aria-atomic="true" className="sr-only" data-testid="route-announcer">
        {navigated ? announcement : ''}
      </output>
    </>
  );
}
