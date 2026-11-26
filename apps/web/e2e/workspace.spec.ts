import { expect, test } from '@playwright/test';
import { announcer, axeViolations, dock, expectEachModuleOnce, hiddenFocusables, openWorkspace, stage } from './helpers';

test.describe('Workspace', () => {
  test('starts with the empty Stage, the Rift and both modules in the Dock', async ({ page }) => {
    await openWorkspace(page, '/');
    await expect(page).toHaveTitle('Робочий простір · RIFTROOM');
    await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
    await expect(page.locator('[data-slot="rift"][data-rift-variant="hero"]')).toHaveCount(1);
    await expect(dock(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    await expect(dock(page).getByRole('heading', { name: 'Музика', exact: true })).toBeVisible();
    await expectEachModuleOnce(page);
    await expect(page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Головна' })).toHaveAttribute('aria-current', 'page');
  });

  test('moves Chat to the Stage and back: URL, layout, focus and announcement agree', async ({ page }) => {
    await openWorkspace(page, '/');
    await dock(page).getByRole('button', { name: 'Відкрити чат у головній області' }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeFocused();
    await expect(announcer(page)).toHaveText('Чат відкрито в головній області');
    await expect(dock(page).getByRole('heading', { name: 'Музика', exact: true })).toBeVisible();
    await expect(dock(page).getByRole('heading', { name: 'Чат', exact: true })).toHaveCount(0);
    await expectEachModuleOnce(page);

    await stage(page).getByRole('button', { name: 'Повернути чат на бічну панель' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(dock(page).getByRole('heading', { name: 'Чат', exact: true })).toBeFocused();
    await expect(announcer(page)).toHaveText('Чат повернуто на бічну панель');
    await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
  });

  test('moves Music without losing play / like state or the engine', async ({ page }) => {
    await openWorkspace(page, '/');
    const engine = await page.locator('[data-playback-engine]').first().getAttribute('data-playback-engine');
    await dock(page).getByRole('button', { name: 'Відтворити' }).click();
    await dock(page).getByRole('button', { name: 'Додати до вподобаного' }).click();
    await dock(page).getByRole('button', { name: 'Відкрити музику в головній області' }).click();
    await expect(page).toHaveURL(/\/music$/);
    await expect(stage(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(stage(page).getByRole('button', { name: 'Додати до вподобаного' })).toHaveAttribute('aria-pressed', 'true');
    await expect(stage(page).locator('[data-playback-engine]')).toHaveAttribute('data-playback-engine', engine ?? '');

    await stage(page).getByRole('button', { name: 'Повернути музику на бічну панель' }).click();
    await expect(dock(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(page.locator(`[data-playback-engine="${engine}"]`)).toHaveCount(1);
  });

  test('keeps the Chat draft across moves', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const composer = stage(page).getByRole('textbox', { name: 'Повідомлення' });
    await composer.fill('Зберемося о дев’ятій');
    await stage(page).getByRole('button', { name: 'Повернути чат на бічну панель' }).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
    await dock(page).getByRole('button', { name: 'Відкрити чат у головній області' }).click();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('Зберемося о дев’ятій');
  });

  test('restores the scroll position of the conversation after a move', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const viewport = stage(page).locator('[data-slot="scroll-area-viewport"]').filter({ has: page.getByRole('log', { name: 'Повідомлення' }) });
    const scrollable = await viewport.evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(scrollable, 'the message list must overflow for this test').toBeGreaterThan(20);
    const target = Math.round(scrollable / 2);
    await viewport.evaluate((element, top) => {
      element.scrollTop = top;
      element.dispatchEvent(new Event('scroll'));
    }, target);

    await stage(page).getByRole('button', { name: 'Повернути чат на бічну панель' }).click();
    await dock(page).getByRole('button', { name: 'Відкрити чат у головній області' }).click();
    const restored = stage(page).locator('[data-slot="scroll-area-viewport"]').filter({ has: page.getByRole('log', { name: 'Повідомлення' }) });
    await expect.poll(() => restored.evaluate((element) => element.scrollTop)).toBe(target);
  });

  test('Back / Forward restore the layouts', async ({ page }) => {
    await openWorkspace(page, '/');
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Музика' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Музика', exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    await page.goBack();
    await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
    await page.goForward();
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    await expectEachModuleOnce(page);
  });

  test('deep links and reload land on the same layout; unknown ids are Not Found', async ({ page }) => {
    await openWorkspace(page, '/chat/c2');
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('Можемо ввечері зібратися в кімнаті');
    await expect(page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' })).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('Можемо ввечері зібратися в кімнаті');
    await page.goto('/chat/bad%20id');
    await expect(page.getByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeVisible();
  });

  test('keyboard only: the rail opens Chat, Tab order reaches it, focus lands on the module', async ({ page }) => {
    await openWorkspace(page, '/');
    const chatLink = page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' });
    for (let i = 0; i < 8; i++) {
      if (await chatLink.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(chatLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/chat/);
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeFocused();
  });

  test('no axe violations and no invisible focusable controls on /, /chat/c1 and /music', async ({ page }) => {
    for (const path of ['/', '/chat/c1', '/music']) {
      await openWorkspace(page, path);
      await expect(page.locator('[data-dockable-surface]')).toHaveCount(2);
      expect(await axeViolations(page), path).toEqual([]);
      expect(await hiddenFocusables(page), path).toEqual([]);
    }
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the Rift is static and moves still work', async ({ page }) => {
    await openWorkspace(page, '/');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    await expect(page.locator('[data-slot="rift"][data-rift-variant="hero"]')).toHaveAttribute('data-rift-animated', 'false');
    await dock(page).getByRole('button', { name: 'Відкрити музику в головній області' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Музика', exact: true })).toBeFocused();
  });
});
