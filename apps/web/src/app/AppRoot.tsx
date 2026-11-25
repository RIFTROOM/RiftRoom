import { RouterProvider } from 'react-router/dom';
import type { RiftroomApp } from './composition/create-app';
import { AppErrorBoundary } from './errors/AppErrorBoundary';
import { AppProviders } from './providers/AppProviders';

/** React root: error boundary → providers (what createApp built) → router. */
export function AppRoot({ app }: { app: RiftroomApp }) {
  return (
    <AppErrorBoundary>
      <AppProviders dependencies={app.dependencies}>
        <RouterProvider router={app.router} />
      </AppProviders>
    </AppErrorBoundary>
  );
}
