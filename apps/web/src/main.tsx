import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './app/AppRoot';
import { readAppConfig } from './app/composition/app-config';
import { createDemoAdapters } from './app/composition/adapters.demo';
import { createApp } from './app/composition/create-app';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('RIFTROOM: #root element is missing in index.html');
}

// Composition root runs exactly once, outside the React tree. Until the backend exists the app runs
// on the demo adapters — chosen here explicitly; a non-demo production build rejects them (F9c).
const app = createApp(readAppConfig(import.meta.env), { adapters: createDemoAdapters() });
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
