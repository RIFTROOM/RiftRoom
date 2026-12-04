import { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';
import { isRouteHandle } from './route-handle';

/**
 * Shell of every route. Keeps routing accessible in a single-page app:
 * - the document title follows the route;
 * - when the focus scope changes after a client-side navigation (not on first load), the new
 *   `<main>` receives focus — unless the screen focused something inside it itself (the Auth forms
 *   focus their first field, DESIGN §4) — and the change is announced. Inside the Workspace scope the Workspace
 *   moves focus and announces moves itself (ADR-0006), so nothing is announced twice.
 */
export function RootRoute() {
  const location = useLocation();
  const matches = useMatches();
  const [initialKey] = useState(location.key);
  const leaf = matches.at(-1);
  const handle = matches.map((match) => match.handle).filter(isRouteHandle).at(-1);
  const title = handle?.title;
  const surface = handle?.surface ?? leaf?.id ?? '';
  const focusScope = handle?.focusScope ?? surface;
  const navigated = location.key !== initialKey;
  const previousScope = useRef(focusScope);

  useEffect(() => {
    document.title = title ? `${title} · RIFTROOM` : 'RIFTROOM';
  }, [title]);

  useEffect(() => {
    if (previousScope.current === focusScope) return;
    previousScope.current = focusScope;
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return;
    // The new screen already placed focus inside itself (an Auth form focuses its first field).
    if (main.contains(document.activeElement) && document.activeElement !== document.body) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus({ preventScroll: true });
  }, [focusScope]);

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
