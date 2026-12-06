import type { RouteObject } from 'react-router';
import { loadAuthScreens } from '../../modules/auth';
import { loadWorkspaceView, type WorkspaceRoutePattern } from '../../modules/workspace';
import { RootRoute } from './RootRoute';
import { RouteErrorScreen } from './RouteErrorScreen';
import { RouteFallback } from './RouteFallback';
import type { RouteHandle } from './route-handle';

export interface WorkspaceRoutesConfig {
  /** From the Workspace module: `/`, `/chat`, `/chat/:conversationId`, `/music`. */
  readonly patterns: readonly WorkspaceRoutePattern[];
  /** Is this path a valid Workspace surface? Malformed ids become Not Found, not a stale layout. */
  readonly isSurfacePath: (path: string) => boolean;
  /** Document title per dockable id. */
  readonly copy: Readonly<Record<string, { title: string }>>;
  /** Loads the dockable surfaces in parallel with the Workspace view (no request waterfall). */
  readonly preloadSurfaces?: () => Promise<unknown>;
}

// Workspace surfaces: the Workspace announces moves and moves focus itself (one focus scope).
const HOME_HANDLE: RouteHandle = { title: 'Робочий простір', announcement: '', surface: 'workspace', focusScope: 'workspace' };

function notFound(): never {
  throw new Response('Not Found', { status: 404, statusText: 'Not Found' });
}

type AuthScreenName = keyof Awaited<ReturnType<typeof loadAuthScreens>>;

/** An Auth screen: its own title, focus moved to its first field by the screen itself. */
function authRoute(path: string, title: string, screen: AuthScreenName): RouteObject {
  return {
    path,
    handle: { title } satisfies RouteHandle,
    lazy: { Component: async () => (await loadAuthScreens())[screen] },
  };
}

/**
 * Route tree (data mode). Every screen is lazy. The Workspace is one layout route whose children
 * are its surfaces: they render nothing themselves — the Workspace module derives the layout from
 * the URL (ADR-0003: the URL is the source of truth for the Stage).
 *
 * A factory, not a shared constant: React Router patches route objects in place when it resolves
 * `lazy`, so every router (HMR, tests) needs its own tree.
 */
export const createAppRoutes = (workspace: WorkspaceRoutesConfig): RouteObject[] => [
  {
    id: 'root',
    Component: RootRoute,
    ErrorBoundary: RouteErrorScreen,
    HydrateFallback: RouteFallback,
    children: [
      {
        id: 'workspace',
        lazy: {
          Component: async () => {
            const [view] = await Promise.all([loadWorkspaceView(), workspace.preloadSurfaces?.()]);
            return view.WorkspaceView;
          },
        },
        children: workspace.patterns.map((pattern): RouteObject => {
          const copy = pattern.dockableId === null ? undefined : workspace.copy[pattern.dockableId];
          const handle: RouteHandle = copy
            ? { title: copy.title, announcement: '', surface: `workspace:${pattern.dockableId}`, focusScope: 'workspace' }
            : HOME_HANDLE;
          const loader = ({ request }: { request: Request }) => (workspace.isSurfacePath(new URL(request.url).pathname) ? null : notFound());
          return pattern.path === null ? { index: true, handle } : { path: pattern.path, handle, loader };
        }),
      },
      // Auth (Stage 4.6): one lazy chunk for all its screens. Signing in is never required for the
      // Workspace; the forms send a signed-in user on to `?returnTo=` (validated — no open redirect).
      authRoute('login', 'Вхід', 'LoginScreen'),
      authRoute('register', 'Створення облікового запису', 'RegisterScreen'),
      authRoute('verify', 'Підтвердження email', 'VerifyScreen'),
      // Stage 6.7: the link of the verification mail (an account; the token is in the fragment, never sent by a GET).
      authRoute('verify-email', 'Підтвердження email', 'VerifyEmailScreen'),
      authRoute('forgot-password', 'Відновлення пароля', 'ForgotPasswordScreen'),
      authRoute('reset-password', 'Новий пароль', 'ResetPasswordScreen'),
      authRoute('account', 'Профіль', 'AccountScreen'),
      {
        path: '*',
        handle: { title: 'Сторінку не знайдено' } satisfies RouteHandle,
        lazy: { Component: async () => (await import('../screens/status/NotFoundScreen')).NotFoundScreen },
      },
    ],
  },
];
