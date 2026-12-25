import { screen, within } from '@testing-library/react';

type Module = 'Чат' | 'Музика';

/** The heading a module has in the context panel. */
export const PANEL_HEADING: Record<Module, string> = { Чат: 'Чат', Музика: 'Зараз грає' };

/**
 * Waits until the app shell (D-15) shows exactly the expected surfaces: the module page in the main
 * area — or Home (the Feed) when there is none — and the context panel: Friends Activity and the
 * modules shown there (Now Playing).
 * The surfaces are lazy (each its own chunk), so "one heading appeared" says nothing about the
 * others: assert layout only after this. While Music is not the open page the mini player is there
 * too (shown below 64rem; jsdom renders it regardless of width). The Music page has a frame of its own (D-17):
 * neither the context panel nor the mini player is beside it.
 */
export async function waitForWorkspace({ stage = [], dock = [] }: { stage?: Module[]; dock?: Module[] }) {
  const stageRegion = await screen.findByRole('main', { name: 'Головна область' });
  for (const name of stage) await within(stageRegion).findByRole('heading', { name });
  if (stage.length === 0) await within(stageRegion).findByRole('heading', { level: 2, name: 'Головна' });
  if (stage.includes('Музика')) {
    await screen.findByRole('region', { name: 'Плеєр' });
    return;
  }
  // The context panel is always there with Friends Activity (D-15 part 2); Dock modules join it.
  const dockRegion = await screen.findByRole('complementary', { name: 'Віджети' });
  await within(dockRegion).findByRole('heading', { level: 2, name: 'Друзі зараз' });
  // In the panel Music is the compact Now Playing (D-15, redesign 3/3): its heading says so.
  for (const name of dock) await within(dockRegion).findByRole('heading', { name: PANEL_HEADING[name] });
  await screen.findByRole('region', { name: 'Міні-плеєр' });
}
