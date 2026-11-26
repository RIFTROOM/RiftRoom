import type { SurfaceNavigatorPort } from '../../application/ports/surface-navigator.port';

/**
 * The part of a React Router data router the adapter needs — structural, so this module never
 * imports react-router (rule L8): any object with this shape works.
 */
export interface DataRouterLike {
  readonly state: { readonly location: { readonly pathname: string } };
  subscribe(listener: (state: { readonly location: { readonly pathname: string } }) => void): () => void;
  navigate(to: string, options?: { replace?: boolean }): Promise<void> | void;
}

/** SurfaceNavigatorPort over the app's React Router (browser history: refresh, deep links, Back / Forward). */
export function createRouterSurfaceNavigator(router: DataRouterLike): SurfaceNavigatorPort {
  return {
    currentPath: () => router.state.location.pathname,
    subscribe(listener) {
      let last = router.state.location.pathname;
      return router.subscribe((state) => {
        // The router also notifies about loading states; only a new location matters here.
        if (state.location.pathname === last) return;
        last = state.location.pathname;
        listener(last);
      });
    },
    navigate(path, options) {
      void router.navigate(path, options?.replace ? { replace: true } : undefined);
    },
  };
}
