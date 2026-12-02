import { screen, within } from '@testing-library/react';

type Module = 'Чат' | 'Музика';

/**
 * Waits until the app shell (D-15) shows exactly the expected surfaces: the module page in the main
 * area — or Home (the Feed) when there is none — and the modules of the context panel (Now Playing).
 * The surfaces are lazy (each its own chunk), so "one heading appeared" says nothing about the
 * others: assert layout only after this. While Music is not the open page the mini player is there
 * too (shown below 64rem; jsdom renders it regardless of width).
 */
export async function waitForWorkspace({ stage = [], dock = [] }: { stage?: Module[]; dock?: Module[] }) {
  const stageRegion = await screen.findByRole('main', { name: 'Головна область' });
  for (const name of stage) await within(stageRegion).findByRole('heading', { name });
  if (stage.length === 0) await within(stageRegion).findByRole('heading', { level: 2, name: 'Головна' });
  if (dock.length > 0) {
    const dockRegion = await screen.findByRole('complementary', { name: 'Віджети' });
    for (const name of dock) await within(dockRegion).findByRole('heading', { name });
  }
  if (!stage.includes('Музика')) await screen.findByRole('region', { name: 'Міні-плеєр' });
}
