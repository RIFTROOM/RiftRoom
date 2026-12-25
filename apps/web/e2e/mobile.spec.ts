import { expect, test } from '@playwright/test';
import { hiddenFocusables, openWorkspace, player, stage, waitForWorkspace } from './helpers';

// Phone sizes from the smallest supported width (320, DESIGN §6 reflow) to large phones.
for (const viewport of [
  { width: 320, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('mobile smoke: one surface at a time, bottom navigation, mini player, no overflow', async ({ page }) => {
      await openWorkspace(page, '/');
      // Home is the Feed, across the full width (the page gutter only); no context panel, no canvas.
      await expect(stage(page)).toHaveAttribute('data-mode', 'home');
      const feedBox = await stage(page).locator('[data-slot="feed"]').boundingBox();
      expect(feedBox?.x).toBe(16);
      expect(feedBox?.width).toBe(viewport.width - 32);
      const mini = page.getByRole('region', { name: 'Міні-плеєр' });
      await expect(mini).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Віджети' })).toHaveCount(0);
      // Friends Activity is a strip above the posts (no context panel on phones).
      await expect(stage(page).getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeVisible();
      await expect(page.locator('canvas')).toHaveCount(0);
      // Bottom bar: the available sections only (Головна · Музика · Чат), nothing overlapping.
      const bar = page.getByRole('navigation', { name: 'Основна навігація' });
      await expect(bar.getByRole('link').filter({ visible: true })).toHaveText(['Головна', 'Музика', 'Чат']);
      const miniBox = await mini.boundingBox();
      const barBox = await bar.boundingBox();
      expect((feedBox?.y ?? 0) + (feedBox?.height ?? 0)).toBeLessThanOrEqual((miniBox?.y ?? 0) + 1);
      expect((miniBox?.y ?? 0) + (miniBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
      // The mini player drives the same playback session as the full surface.
      await mini.getByRole('button', { name: 'Відтворити' }).tap();
      await expect(mini.getByRole('button', { name: 'Пауза' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

      await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).tap();
      await expect(page).toHaveURL(/\/chat/);
      await waitForWorkspace(page, '/chat');
      await expect(page.getByRole('heading', { name: 'Чат', exact: true }).filter({ visible: true })).toHaveCount(1);
      expect(await hiddenFocusables(page)).toEqual([]);

      // Music in the Stage: its mini player steps aside (never two Music controls on screen).
      await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Музика' }).tap();
      await waitForWorkspace(page, '/music');
      await expect(page.getByRole('region', { name: 'Міні-плеєр' })).toHaveCount(0);
      await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });
}
