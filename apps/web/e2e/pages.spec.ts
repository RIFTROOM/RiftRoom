import { expect, test, type Page } from '@playwright/test';
import { axeViolations, dock, openWorkspace, stage, visiblePlaybackControls, waitForWorkspace } from './helpers';

/*
 * Chat & Music integration (D-15, redesign 3/3): the Chat and Music pages, compact Now Playing and
 * the mobile mini player — by DOM geometry and roles, no screenshots.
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

test.describe('Music page and Now Playing (desktop)', () => {
  test('compact Now Playing: one row, play / like, opens the Music page with the same session', async ({ page }) => {
    await openWorkspace(page, '/');
    const nowPlaying = dock(page).getByRole('region', { name: 'Зараз грає' });
    const box = await nowPlaying.boundingBox();
    expect(box?.height ?? 999).toBeLessThan(200);
    await expect(nowPlaying.getByRole('progressbar', { name: 'Позиція відтворення' })).toHaveJSProperty('value', 44);
    expect(await visiblePlaybackControls(page)).toBe(1);
    await nowPlaying.getByRole('button', { name: 'Відтворити' }).click();
    await nowPlaying.getByRole('button', { name: 'Додати до вподобаного' }).click();
    const engine = await page.locator('[data-playback-engine]').first().getAttribute('data-playback-engine');
    await nowPlaying.getByRole('button', { name: 'Відкрити музику' }).click();
    await expect(page).toHaveURL(/\/music$/);
    const music = stage(page).getByRole('region', { name: 'Музика' });
    await expect(stage(page).getByRole('heading', { level: 2, name: 'Музика' })).toBeFocused();
    await expect(music.getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(music.getByRole('button', { name: 'Додати до вподобаного' })).toHaveAttribute('aria-pressed', 'true');
    await expect(music.getByRole('list', { name: 'Вподобане' })).toContainText('Midnight Echo');
    await expect(music.getByRole('button', { name: 'Наступний трек — незабаром' })).toBeDisabled();
    await expect(page.locator('[data-playback-engine]')).toHaveCount(1);
    await expect(page.locator('[data-playback-engine]')).toHaveAttribute('data-playback-engine', engine ?? '');
    expect(await visiblePlaybackControls(page)).toBe(1);
    // Collapsing puts Music back into the panel and focus on Now Playing.
    await music.getByRole('button', { name: 'Згорнути музику' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(dock(page).getByRole('heading', { name: 'Зараз грає' })).toBeFocused();
    await expect(dock(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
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

  test('Chat: list, then the conversation alone with "back"; focus follows; the composer sits above the mini player', async ({ page }) => {
    await openWorkspace(page, '/chat');
    const chat = stage(page).getByRole('region', { name: 'Чат' });
    await expect(chat.getByRole('region', { name: 'Розмови' })).toBeVisible();
    await expect(chat.getByRole('log')).toHaveCount(0);
    await chat.getByRole('button', { name: /Олексій Коваль/ }).tap();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(chat.getByRole('region', { name: 'Розмови' })).toBeHidden();
    await expect(chat.getByRole('heading', { level: 3, name: 'Олексій Коваль' })).toBeFocused();
    const composer = await chat.getByRole('textbox', { name: 'Повідомлення' }).boundingBox();
    const mini = await page.getByRole('region', { name: 'Міні-плеєр' }).boundingBox();
    expect((composer?.y ?? 0) + (composer?.height ?? 0)).toBeLessThanOrEqual(mini?.y ?? 0);
    await chat.getByRole('button', { name: 'До розмов' }).tap();
    await expect(page).toHaveURL(/\/chat$/);
    await expect(chat.getByRole('button', { name: /Олексій Коваль/ })).toBeFocused();
    expect(await noOverflow(page)).toBe(true);
  });

  test('mini player: above the bottom navigation, 44 px targets, the same session; it opens Music', async ({ page }) => {
    await openWorkspace(page, '/');
    const mini = page.getByRole('region', { name: 'Міні-плеєр' });
    const bar = page.getByRole('navigation', { name: 'Основна навігація' });
    const miniBox = await mini.boundingBox();
    const barBox = await bar.boundingBox();
    expect((miniBox?.y ?? 0) + (miniBox?.height ?? 0)).toBeLessThanOrEqual((barBox?.y ?? 0) + 1);
    for (const button of await mini.getByRole('button').all()) expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    expect(await visiblePlaybackControls(page)).toBe(1);
    await mini.getByRole('button', { name: 'Відтворити' }).tap();
    await mini.getByRole('button', { name: /^Відкрити музику:/ }).tap();
    await expect(page).toHaveURL(/\/music$/);
    await expect(stage(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Міні-плеєр' })).toHaveCount(0);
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
      if (path === '/music') await expect(stage(page).getByRole('button', { name: /^(Відтворити|Пауза)$/ })).toBeInViewport();
    }
  });
}
