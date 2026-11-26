import { screen, within } from '@testing-library/react';

type Module = 'Чат' | 'Музика';

/**
 * Waits until the Workspace shows exactly the expected surfaces — each module heading in its region,
 * and (when Music is not in the Stage) the mobile mini player. The surfaces are lazy (each its own
 * chunk), so "one heading appeared" says nothing about the others: assert layout only after this.
 */
export async function waitForWorkspace({ stage = [], dock = [] }: { stage?: Module[]; dock?: Module[] }) {
  const stageRegion = await screen.findByRole('main', { name: 'Головна область' });
  const dockRegion = await screen.findByRole('complementary', { name: 'Віджети' });
  for (const name of stage) await within(stageRegion).findByRole('heading', { name });
  for (const name of dock) await within(dockRegion).findByRole('heading', { name });
  if (!stage.includes('Музика')) await screen.findByRole('region', { name: 'Міні-плеєр' });
}
