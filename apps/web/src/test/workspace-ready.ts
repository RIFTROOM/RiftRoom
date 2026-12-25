import { screen, within } from '@testing-library/react';

type Module = 'Чат' | 'Музика';

/**
 * Waits until the app shell (D-18) shows exactly the expected surfaces: the module page in the main area — or Home (the
 * Feed) when there is none — the player, and the context panel with Friends Activity. The surfaces are lazy (each its own
 * chunk), so "one heading appeared" says nothing about the others: assert layout only after this. The Music page has a
 * frame of its own (D-17): the same player, no context panel.
 */
export async function waitForWorkspace({ stage = [] }: { stage?: Module[] } = {}) {
  const stageRegion = await screen.findByRole('main', { name: 'Головна область' });
  for (const name of stage) await within(stageRegion).findByRole('heading', { name });
  if (stage.length === 0) await within(stageRegion).findByRole('heading', { level: 2, name: 'Головна' });
  await screen.findByRole('region', { name: 'Плеєр' });
  if (stage.includes('Музика')) return;
  const dockRegion = await screen.findByRole('complementary', { name: 'Віджети' });
  await within(dockRegion).findByRole('heading', { level: 2, name: 'Друзі зараз' });
}
