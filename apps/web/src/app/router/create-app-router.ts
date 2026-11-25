import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router';
import { createAppRoutes } from './routes';

export type AppHistory = { kind: 'browser' } | { kind: 'memory'; initialEntries?: string[] };
export type AppRouter = ReturnType<typeof createBrowserRouter>;

/** Browser history in the app; memory history (with deep-link entries) in tests. */
export function createAppRouter(history: AppHistory, routes: RouteObject[] = createAppRoutes()): AppRouter {
  return history.kind === 'memory'
    ? createMemoryRouter(routes, { initialEntries: history.initialEntries ?? ['/'] })
    : createBrowserRouter(routes);
}
