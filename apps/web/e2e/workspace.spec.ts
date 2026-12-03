import { expect, test } from '@playwright/test';
import { announcer, axeViolations, dock, expectEachModuleOnce, hiddenFocusables, openWorkspace, stage, waitForWorkspace } from './helpers';

test.describe('Workspace', () => {
  test('starts on Home: sidebar, top search, the Feed, Now Playing; no Rift, no WebGL', async ({ page }) => {
    // The old 3D Rift never runs: its chunk and the WebGL probe worker are not fetched.
    const fetched: string[] = [];
    page.on('request', (request) => fetched.push(request.url()));
    await openWorkspace(page, '/');
    await expect(page).toHaveTitle('Робочий простір · RIFTROOM');
    await expect(stage(page).getByRole('feed', { name: 'Стрічка' }).getByRole('article')).toHaveCount(6);
    await expect(page.getByRole('searchbox', { name: /Пошук людей, музики й постів/ })).toBeDisabled();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(page.locator('[data-slot="rift"]')).toHaveCount(0);
    expect(fetched.filter((url) => /RiftHeroScene|webgl-probe/.test(url))).toEqual([]);
    await expectEachModuleOnce(page);
    await expect(page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Головна', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('opens the Chat from the sidebar and closes it: URL, layout, focus and announcement agree', async ({ page }) => {
    await openWorkspace(page, '/');
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    await expect(page).toHaveURL(/\/chat$/);
    await waitForWorkspace(page, '/chat');
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeFocused();
    await expect(announcer(page)).toHaveText('Чат відкрито');
    await expectEachModuleOnce(page);

    await stage(page).getByRole('button', { name: 'Закрити чат' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(stage(page).getByRole('heading', { level: 2, name: 'Головна', exact: true })).toBeFocused();
    await expect(announcer(page)).toHaveText('Чат закрито');
    await expect(stage(page)).toHaveAttribute('data-mode', 'home');
  });

  test('opens Music from Now Playing without losing play / like state or the engine', async ({ page }) => {
    await openWorkspace(page, '/');
    const engine = await page.locator('[data-playback-engine]').first().getAttribute('data-playback-engine');
    await dock(page).getByRole('button', { name: 'Відтворити' }).click();
    await dock(page).getByRole('button', { name: 'Додати до вподобаного' }).click();
    await dock(page).getByRole('button', { name: 'Відкрити музику' }).click();
    await expect(page).toHaveURL(/\/music$/);
    await expect(stage(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(stage(page).getByRole('button', { name: 'Додати до вподобаного' })).toHaveAttribute('aria-pressed', 'true');
    await expect(stage(page).locator('[data-playback-engine]')).toHaveAttribute('data-playback-engine', engine ?? '');
    // The position did not move and the queue is shown once (Music module, demo session).
    await expect(stage(page).getByRole('slider', { name: 'Позиція відтворення' })).toHaveAttribute('aria-valuenow', '44');
    for (const title of ['Northern Lights', 'Тиша над Дніпром', 'Low Tide']) await expect(page.getByText(title, { exact: true }).filter({ visible: true })).toHaveCount(1);
    // Music is the open page: the context panel keeps Friends Activity only.
    await expect(dock(page).getByRole('heading', { name: 'Зараз грає', exact: true })).toHaveCount(0);
    await expect(dock(page).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeVisible();

    // Music → Chat → Music: the session is the same, still playing (Now Playing beside the Chat).
    const rail = page.getByRole('navigation', { name: 'Основна навігація' });
    await rail.getByRole('link', { name: 'Чат' }).click();
    await waitForWorkspace(page, '/chat');
    await expect(dock(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await rail.getByRole('link', { name: 'Музика' }).click();
    await waitForWorkspace(page, '/music');
    await expect(stage(page).getByRole('button', { name: 'Пауза' })).toBeVisible();

    await stage(page).getByRole('button', { name: 'Згорнути музику' }).click();
    await expect(dock(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(dock(page).getByRole('heading', { name: 'Зараз грає', exact: true })).toBeFocused();
    await expect(page.locator(`[data-playback-engine="${engine}"]`)).toHaveCount(1);
    await expectEachModuleOnce(page);
  });

  test('keeps the Chat draft across moves', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const composer = stage(page).getByRole('textbox', { name: 'Повідомлення' });
    await composer.fill('Зберемося о дев’ятій');
    await stage(page).getByRole('button', { name: 'Закрити чат' }).click();
    await expect(stage(page)).toHaveAttribute('data-mode', 'home');
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('Зберемося о дев’ятій');
  });

  test('restores the scroll position of the conversation after a move', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    // Messages come from the Chat module (async port): wait for the last one before measuring.
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('До зустрічі в кімнаті!');
    const viewport = stage(page).locator('[data-slot="scroll-area-viewport"]').filter({ has: page.getByRole('log', { name: 'Повідомлення' }) });
    const scrollable = await viewport.evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(scrollable, 'the message list must overflow for this test').toBeGreaterThan(20);
    const target = Math.round(scrollable / 2);
    await viewport.evaluate((element, top) => {
      element.scrollTop = top;
      element.dispatchEvent(new Event('scroll'));
    }, target);

    await stage(page).getByRole('button', { name: 'Закрити чат' }).click();
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    const restored = stage(page).locator('[data-slot="scroll-area-viewport"]').filter({ has: page.getByRole('log', { name: 'Повідомлення' }) });
    await expect.poll(() => restored.evaluate((element) => element.scrollTop)).toBe(target);
  });

  test('Chat module: drafts are per conversation, search filters the list, an unknown conversation selects nothing', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const composer = stage(page).getByRole('textbox', { name: 'Повідомлення' });
    const conversations = stage(page).getByRole('list', { name: 'Розмови' }).getByRole('button');
    await composer.fill('чернетка для Олексія');
    await conversations.filter({ hasText: 'Марія Шевчук' }).click();
    await expect(page).toHaveURL(/\/chat\/c2$/);
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('Можемо ввечері зібратися в кімнаті');
    await expect(composer).toHaveValue('');
    await composer.fill('чернетка для Марії');
    await page.goBack();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(composer).toHaveValue('чернетка для Олексія');
    await page.goForward();
    await expect(composer).toHaveValue('чернетка для Марії');

    const search = stage(page).getByRole('searchbox', { name: 'Пошук розмов' });
    await search.fill('кімнат');
    await expect(conversations).toHaveCount(1);
    await expect(conversations).toContainText('Марія Шевчук');
    await search.fill('');
    await expect(conversations).toHaveCount(4);

    await page.goto('/chat/zzz');
    await waitForWorkspace(page, '/chat/zzz');
    await expect(stage(page).getByText('Такої розмови немає. Оберіть іншу зі списку.')).toBeVisible();
    await expect(stage(page).getByRole('list', { name: 'Розмови' }).locator('[aria-current="true"]')).toHaveCount(0);
    await expectEachModuleOnce(page);
  });

  test('Back / Forward restore the layouts', async ({ page }) => {
    await openWorkspace(page, '/');
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Музика' }).click();
    await waitForWorkspace(page, '/music');
    await page.goBack();
    await expect(page).toHaveURL(/\/chat$/);
    await waitForWorkspace(page, '/chat');
    await page.goBack();
    await waitForWorkspace(page, '/');
    await page.goForward();
    await waitForWorkspace(page, '/chat');
    await expectEachModuleOnce(page);
  });

  test('deep links and reload land on the same layout; unknown ids are Not Found', async ({ page }) => {
    await openWorkspace(page, '/chat/c2');
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('Можемо ввечері зібратися в кімнаті');
    await expect(page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' })).toHaveAttribute('aria-current', 'page');
    await page.reload();
    await waitForWorkspace(page, '/chat/c2');
    await expect(stage(page).getByRole('log', { name: 'Повідомлення' })).toContainText('Можемо ввечері зібратися в кімнаті');
    await page.goto('/chat/bad%20id');
    await expect(page.getByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeVisible();
  });

  test('keyboard only: the sidebar opens Chat, Tab order reaches it, focus lands on the module', async ({ page }) => {
    await openWorkspace(page, '/');
    const chatLink = page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' });
    for (let i = 0; i < 10; i++) {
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
      // Home + Now Playing; Chat page + Now Playing; Music page alone.
      await expect(page.locator('[data-dockable-surface]')).toHaveCount(path === '/music' ? 1 : 2);
      expect(await axeViolations(page), path).toEqual([]);
      expect(await hiddenFocusables(page), path).toEqual([]);
    }
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing animates at rest and moves still work', async ({ page }) => {
    await openWorkspace(page, '/');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expect(page.locator('canvas')).toHaveCount(0);
    await dock(page).getByRole('button', { name: 'Відкрити музику' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Музика', exact: true })).toBeFocused();
  });
});
