import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './app/AppRoot';
import type { AppAdapters } from './app/composition/adapters';
import { readAppConfig } from './app/composition/app-config';
import { createDemoAdapters } from './app/composition/adapters.demo';
import { createApp } from './app/composition/create-app';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('RIFTROOM: #root element is missing in index.html');
}

/**
 * Which Auth the app runs on — chosen here, once, explicitly; never switched at run time (no fallback from one to
 * the other after a 401 or a 503):
 * - the demo (default, and the only one in any build: `vite build --mode demo`) — a local demo profile, no server;
 * - the local API (Stage 6.7) — ONLY under `vite` development with VITE_RIFTROOM_AUTH_HTTP=enabled, against the
 *   local API with RIFTROOM_AUTH_HTTP=enabled. `import.meta.env.DEV` is a build-time `false` in every build, so the
 *   branch and its adapter are removed from a production bundle (AUTH_LOGIN.md: real auth stays off in production).
 */
const localApiAuth = import.meta.env.DEV && import.meta.env.VITE_RIFTROOM_AUTH_HTTP === 'enabled';

async function chooseAdapters(): Promise<AppAdapters> {
  if (localApiAuth) {
    const { createLocalApiAdapters } = await import('./app/composition/adapters.local-api');
    return createLocalApiAdapters({ window });
  }
  return createDemoAdapters();
}

void chooseAdapters().then((adapters) => {
  // Composition root runs exactly once, outside the React tree.
  const app = createApp(readAppConfig(import.meta.env), { adapters });
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <AppRoot app={app} />
    </StrictMode>,
  );

  // Dev hot reload replaces this module: release the old app before a new one is created.
  import.meta.hot?.dispose(() => {
    root.unmount();
    app.dispose();
  });
});
