import { expect, test } from '@playwright/test';
import { hiddenFocusables, openWorkspace, stage, waitForWorkspace } from './helpers';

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
      await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
      const mini = page.getByRole('region', { name: 'Міні-плеєр' });
      await expect(mini).toBeVisible();
      await expect(page.getByRole('complementary', { name: 'Віджети' })).toBeHidden();
      // The global Rift background fills the phone screen too (one instance, decorative).
      const box = await page.locator('[data-slot="workspace-background"]').boundingBox();
      expect([box?.width, box?.height]).toEqual([viewport.width, viewport.height]);
      await expect(page.locator('[data-slot="rift"]')).toHaveCount(1);
      // Soft focus on the background only; the mini player and the bottom navigation are not filtered.
      expect(await page.locator('[data-slot="workspace-background-focus"]').evaluate((element) => getComputedStyle(element).filter)).toMatch(/^blur\([3-5](\.\d+)?px\)$/);
      for (const sharp of [page.getByRole('region', { name: 'Міні-плеєр' }), page.getByRole('navigation', { name: 'Основна навігація' })]) {
        expect(await sharp.evaluate((element) => { for (let n: Element | null = element; n; n = n.parentElement) if (getComputedStyle(n).filter !== 'none') return false; return true; })).toBe(true);
      }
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
      await expect(stage(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  });
}
