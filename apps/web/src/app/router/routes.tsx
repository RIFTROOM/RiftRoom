import type { RouteObject } from 'react-router';
import { RootRoute } from './RootRoute';
import { RouteErrorScreen } from './RouteErrorScreen';
import { RouteFallback } from './RouteFallback';
import type { RouteHandle } from './route-handle';

/**
 * Route tree (data mode). Every screen is a lazy route: its code is fetched on first visit, so the
 * Auth screens do not weigh on the Workspace and vice versa. Stage 4 PR B adds the Workspace
 * surfaces (`/chat/:id`, `/music/...`) under the index route via the SurfaceNavigatorPort.
 *
 * A factory, not a shared constant: React Router patches route objects in place when it resolves
 * `lazy`, so every router (HMR, tests) needs its own tree.
 */
export const createAppRoutes = (): RouteObject[] => [
  {
    id: 'root',
    Component: RootRoute,
    ErrorBoundary: RouteErrorScreen,
    HydrateFallback: RouteFallback,
    children: [
      {
        index: true,
        handle: { title: 'Робочий простір' } satisfies RouteHandle,
        lazy: { Component: async () => (await import('../screens/workspace/WorkspaceScreen')).WorkspaceScreen },
      },
      {
        path: 'login',
        handle: { title: 'Вхід' } satisfies RouteHandle,
        lazy: { Component: async () => (await import('../screens/auth/LoginScreen')).LoginScreen },
      },
      {
        path: 'register',
        handle: { title: 'Реєстрація' } satisfies RouteHandle,
        lazy: { Component: async () => (await import('../screens/auth/RegisterScreen')).RegisterScreen },
      },
      {
        path: '*',
        handle: { title: 'Сторінку не знайдено' } satisfies RouteHandle,
        lazy: { Component: async () => (await import('../screens/status/NotFoundScreen')).NotFoundScreen },
      },
    ],
  },
];
