import { expect, test, type Page } from '@playwright/test';
import { axeViolations, hiddenFocusables, openWorkspace, player, stage, visiblePlaybackControls, waitForWorkspace } from './helpers';

// The Music page on phones: touch, one thumb, a notch. The sections are tabs under the player (DESIGN D-17).

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Розділи музики' }).filter({ visible: true });
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const viewport of [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('tabs, the player above them, the whole track, "more" — no overflow, axe clean', async ({ page }) => {
      await openWorkspace(page, '/music');
      const bar = (await player(page).boundingBox())!;
      const row = (await tabs(page).boundingBox())!;
      expect(bar.x).toBe(10);
      expect(bar.width).toBe(viewport.width - 20);
      expect(row.y - (bar.y + bar.height)).toBeCloseTo(10, 0);
      expect(viewport.height - (row.y + row.height)).toBeCloseTo(10, 0);
      for (const name of ['Медіатека', 'Черга', 'Звучання', 'Головна']) {
        await tabs(page).getByRole('link', { name, exact: true }).tap();
        await expect(tabs(page).getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
        expect(await noOverflow(page), name).toBe(true);
        expect(await axeViolations(page), name).toEqual([]);
        expect(await hiddenFocusables(page), name).toEqual([]);
        expect(await visiblePlaybackControls(page), name).toBe(1);
      }

      await player(page).getByRole('button', { name: /^Зараз грає: Midnight Echo/ }).tap();
      await expect(page).toHaveURL(/\/music\/now$/);
      await expect(stage(page).getByRole('heading', { level: 4, name: 'Midnight Echo' })).toBeInViewport();
      // The switches that the small player has no room for.
      await stage(page).getByRole('button', { name: 'Повтор треку' }).tap();
      await expect(stage(page).getByRole('button', { name: 'Повтор треку' })).toHaveAttribute('aria-pressed', 'true');
      await stage(page).getByRole('link', { name: 'Текст' }).tap();
      await expect(stage(page).getByRole('region', { name: 'Текст треку' }).locator('[aria-current="true"]')).toBeInViewport();
      expect(await noOverflow(page)).toBe(true);
      expect(await axeViolations(page)).toEqual([]);

      await tabs(page).getByRole('button', { name: 'Ще' }).tap();
      const more = page.getByRole('dialog', { name: 'Музика' });
      await more.getByRole('link', { name: 'Пізній вечір' }).tap();
      await expect(more).toHaveCount(0);
      await expect(stage(page).getByRole('heading', { level: 3, name: 'Пізній вечір' })).toBeVisible();
    });
  });
}

test('the way out to Home and the Chat stays at hand; the mini player goes on with the same track', async ({ page }) => {
  await openWorkspace(page, '/music');
  await player(page).getByRole('button', { name: 'Відтворити' }).tap();
  const navigation = page.getByRole('navigation', { name: 'Основна навігація' });
  await expect(navigation.getByRole('link').filter({ visible: true })).toHaveCount(2);
  await navigation.getByRole('link', { name: 'Чат' }).tap();
  await waitForWorkspace(page, '/chat');
  await expect(page.getByRole('region', { name: 'Міні-плеєр' }).getByRole('button', { name: 'Пауза' })).toBeVisible();
});

test('typing in the search: the player and the tabs make room for the keyboard', async ({ page }) => {
  await openWorkspace(page, '/music');
  await page.getByRole('searchbox', { name: 'Пошук треків' }).tap();
  await expect(player(page)).toBeHidden();
  await expect(tabs(page)).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Пошук треків' }).fill('low');
  await stage(page).getByRole('button', { name: /^Відтворити: Low Tide/ }).tap();
  await expect(player(page).getByText('Low Tide')).toBeVisible();
});

test('safe areas: the header is below the notch, the tabs above the home indicator', async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
  await openWorkspace(page, '/music');
  expect((await page.getByRole('searchbox', { name: 'Пошук треків' }).boundingBox())!.y).toBeGreaterThanOrEqual(47);
  const row = (await tabs(page).boundingBox())!;
  expect(row.y + row.height).toBeLessThanOrEqual(844 - 34);
});
