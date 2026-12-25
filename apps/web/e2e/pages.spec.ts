import { expect, test, type Page } from '@playwright/test';
import { axeViolations, openWorkspace, player, stage, startMusic, visiblePlaybackControls, waitForWorkspace } from './helpers';

/*
 * The Chat and Music pages and the player that is on both — by DOM geometry and roles, no screenshots.
 */

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Chat page (desktop)', () => {
  test('two columns: conversations and the open conversation scroll independently; the composer stays on screen', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const chat = stage(page).getByRole('region', { name: 'Чат' });
    const list = chat.getByRole('region', { name: 'Розмови' });
    const thread = chat.getByRole('region', { name: 'Олексій Коваль' });
    const listBox = await list.boundingBox();
    const threadBox = await thread.boundingBox();
    expect(listBox && threadBox && listBox.x + listBox.width <= threadBox.x + 1).toBe(true);
    // Two separate scroll containers (the list and the messages), not one page scroll.
    const viewports = chat.locator('[data-slot="scroll-area-viewport"]');
    await expect(viewports).toHaveCount(2);
    const composer = thread.getByRole('textbox', { name: 'Повідомлення' });
    const box = await composer.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
    await expect(thread.getByRole('button', { name: 'Надіслати — незабаром' })).toBeDisabled();
    await expect(chat.getByRole('button', { name: 'До розмов' })).toBeHidden();
    expect(await noOverflow(page)).toBe(true);
  });

  test('keyboard: pick another conversation from the list; its draft is its own; Back / Forward / reload keep the URL in charge', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const chat = stage(page).getByRole('region', { name: 'Чат' });
    await chat.getByRole('textbox', { name: 'Повідомлення' }).fill('чернетка для Олексія');
    const maria = chat.getByRole('button', { name: /Марія Шевчук/ });
    await maria.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/chat\/c2$/);
    await expect(maria).toBeFocused();
    await expect(chat.getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toBeVisible();
    await expect(chat.getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('');
    await page.goBack();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(chat.getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('чернетка для Олексія');
    await page.goForward();
    await expect(chat.getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toBeVisible();
    await page.reload();
    await waitForWorkspace(page, '/chat/c2');
    await expect(stage(page).getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toBeVisible();
  });
});

test.describe('the player (desktop)', () => {
  test('on Home it is the whole player: the transport, the volume, and the ways into the Music page', async ({ page }) => {
    await startMusic(page, '/');
    const engine = await page.locator('[data-playback-engine]').getAttribute('data-playback-engine');
    expect(await visiblePlaybackControls(page)).toBe(1);
    await player(page).getByRole('button', { name: 'Додати до улюблених' }).click();
    await player(page).getByRole('button', { name: 'Наступний трек' }).click();
    await expect(player(page).getByText('Northern Lights')).toBeVisible();
    await player(page).getByRole('button', { name: 'Попередній трек' }).click();
    await player(page).getByRole('slider', { name: 'Гучність' }).press('ArrowLeft');
    await expect(player(page).getByRole('slider', { name: 'Гучність' })).toHaveAttribute('aria-valuenow', '99');
    for (const [name, path] of [['Черга', 'queue'], ['Звучання', 'sound'], ['Текст треку', 'lyrics'], ['Зараз грає', 'now']] as const) {
      await player(page).getByRole('button', { name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/music/${path}$`));
      await waitForWorkspace(page, `/music/${path}`);
      await page.goBack();
      await waitForWorkspace(page, '/');
    }
    await expect(player(page).getByRole('button', { name: 'Додати до улюблених' })).toHaveAttribute('aria-pressed', 'true');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(page.locator('[data-playback-engine]')).toHaveCount(1);
    await expect(page.locator('[data-playback-engine]')).toHaveAttribute('data-playback-engine', engine ?? '');
  });

  test('no axe violations on the Chat and Music pages', async ({ page }) => {
    for (const path of ['/chat', '/chat/c1', '/music']) {
      await openWorkspace(page, path);
      expect(await axeViolations(page), path).toEqual([]);
    }
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('Chat: list, then the conversation alone with "back"; focus follows; the composer sits above the player', async ({ page }) => {
    await openWorkspace(page, '/chat');
    const chat = stage(page).getByRole('region', { name: 'Чат' });
    await expect(chat.getByRole('region', { name: 'Розмови' })).toBeVisible();
    await expect(chat.getByRole('log')).toHaveCount(0);
    await chat.getByRole('button', { name: /Олексій Коваль/ }).tap();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(chat.getByRole('region', { name: 'Розмови' })).toBeHidden();
    await expect(chat.getByRole('heading', { level: 3, name: 'Олексій Коваль' })).toBeFocused();
    const composer = await chat.getByRole('textbox', { name: 'Повідомлення' }).boundingBox();
    const mini = await player(page).boundingBox();
    expect((composer?.y ?? 0) + (composer?.height ?? 0)).toBeLessThanOrEqual(mini?.y ?? 0);
    await chat.getByRole('button', { name: 'До розмов' }).tap();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(chat.getByRole('button', { name: /Олексій Коваль/ })).toBeFocused();
    expect(await noOverflow(page)).toBe(true);
  });

  test('the player: above the tabs, 44 px targets, the same session in Music', async ({ page }) => {
    await startMusic(page, '/');
    const bar = (await player(page).boundingBox())!;
    const tabs = (await page.getByRole('navigation', { name: 'Основна навігація' }).boundingBox())!;
    expect(tabs.y - bar.y - bar.height).toBeCloseTo(10, 0);
    // The whole area that takes a press, the invisible margin around small buttons included.
    const targets = await player(page)
      .getByRole('button')
      .filter({ visible: true })
      .evaluateAll((buttons) =>
        buttons.map((button) => {
          const { x, y, width, height } = button.getBoundingClientRect();
          const hit = (dy: number) => button.contains(document.elementFromPoint(x + width / 2, y + height / 2 + dy));
          return hit(-21) && hit(21);
        }),
      );
    expect(targets).toEqual([true, true, true, true]);
    expect(await visiblePlaybackControls(page)).toBe(1);
    await player(page).getByRole('button', { name: /^Зараз грає:/ }).tap();
    await expect(page).toHaveURL(/\/music\/now$/);
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    expect(await visiblePlaybackControls(page)).toBe(1);
  });
});

for (const viewport of [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
]) {
  test(`${viewport.width}×${viewport.height}: Home, Chat and Music — no overflow, one playback control, controls reachable`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const path of ['/', '/chat/c1', '/music']) {
      await openWorkspace(page, path);
      expect(await noOverflow(page), path).toBe(true);
      expect(await visiblePlaybackControls(page), path).toBe(1);
      if (path === '/chat/c1') await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toBeInViewport();
      if (path === '/music') await expect(player(page).getByRole('button', { name: /^(Відтворити|Пауза)$/ })).toBeInViewport();
    }
  });
}
