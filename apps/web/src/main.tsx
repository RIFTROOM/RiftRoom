import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot } from './app/AppRoot';
import { readAppConfig } from './app/composition/app-config';
import { createApp } from './app/composition/create-app';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('RIFTROOM: #root element is missing in index.html');
}

// Composition root runs exactly once, outside the React tree.
const app = createApp(readAppConfig(import.meta.env));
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
