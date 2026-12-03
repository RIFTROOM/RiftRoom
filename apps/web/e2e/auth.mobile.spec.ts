import { expect, test } from '@playwright/test';
import { hiddenFocusables, openWorkspace, waitForWorkspace } from './helpers';

// Auth on phones (mobile project: touch, isMobile). The sidebar is the bottom bar there, so the
// account lives in the top bar: "Увійти" for a guest, the avatar of the demo profile once signed in.

for (const viewport of [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('top-bar account: sign in with the demo, the profile, logout — no overflow, nothing hidden but focusable', async ({ page }) => {
      await openWorkspace(page, '/chat');
      const header = page.getByRole('banner');
      await header.getByRole('link', { name: 'Увійти' }).tap();
      await expect(page).toHaveURL(/\/login\?returnTo=%2Fchat$/);
      await expect(page.getByRole('main', { name: 'Вхід' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      // The email keyboard and password manager hints are right on touch devices too.
      await expect(page.getByLabel('Email')).toHaveAttribute('type', 'email');
      await expect(page.getByLabel('Email')).toHaveAttribute('autocomplete', 'username');
      expect(await hiddenFocusables(page)).toEqual([]);

      await page.getByRole('button', { name: 'Увійти в деморежим' }).tap();
      await expect(page).toHaveURL(/\/chat$/);
      await waitForWorkspace(page, '/chat');
      const profile = header.getByRole('link', { name: 'Профіль: Демо-користувач, Деморежим' });
      await expect(profile).toBeVisible();
      await profile.tap();
      await expect(page.getByRole('main', { name: 'Профіль' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await page.getByRole('button', { name: 'Вийти' }).tap();
      await waitForWorkspace(page, '/');
      await expect(header.getByRole('link', { name: 'Увійти' })).toBeVisible();
    });
  });
}
