import { expect, test } from '@playwright/test';
import { hiddenFocusables, openWorkspace, stage } from './helpers';

test('mobile smoke: one surface at a time, bottom navigation, mini player, no overflow', async ({ page }) => {
  await openWorkspace(page, '/');
  await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
  await expect(page.getByRole('region', { name: 'Міні-плеєр' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Віджети' })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

  await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).tap();
  await expect(page).toHaveURL(/\/chat/);
  await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Чат', exact: true }).filter({ visible: true })).toHaveCount(1);
  expect(await hiddenFocusables(page)).toEqual([]);
});
