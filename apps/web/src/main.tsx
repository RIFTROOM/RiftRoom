import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createApp } from './app/composition/create-app';
import './styles.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('RIFTROOM: #root element is missing in index.html');
}

// Composition root runs exactly once, outside the React tree.
const app = createApp({ apiBaseUrl: '' });

createRoot(container).render(
  <StrictMode>
    <App services={app} />
  </StrictMode>,
);
