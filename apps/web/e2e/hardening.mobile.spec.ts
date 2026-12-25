import { expect, test, type Page } from '@playwright/test';
import { openWorkspace, stage } from './helpers';

/*
 * Stage 4.7 — phone hardening on a touch device (project `mobile`: 390×844, isMobile, hasTouch, so
 * `(pointer: coarse)` matches). The software keyboard cannot be opened in Chrome emulation: it is
 * simulated the way Android resizes the layout with `interactive-widget=resizes-content` — the
 * viewport gets shorter while the field has focus.
 */

const miniPlayer = (page: Page) => page.getByRole('region', { name: 'Міні-плеєр' });
const navigation = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });

test('touch: every text field is at least 16px, so iOS does not zoom the page on focus', async ({ page }) => {
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
  for (const path of ['/', '/chat', '/chat/c1', '/music', '/login', '/register', '/forgot-password']) {
    if (path.startsWith('/chat') || path === '/music' || path === '/') await openWorkspace(page, path);
    else {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('input:not([type="checkbox"]):not([disabled]), textarea:not([disabled])')]
        .filter((field) => field.checkVisibility())
        .map((field) => ({ name: field.getAttribute('aria-label') ?? field.getAttribute('name') ?? field.id, size: parseFloat(getComputedStyle(field).fontSize) })),
    );
    expect(sizes.length, path).toBeGreaterThan(0);
    for (const field of sizes) expect(field.size, `${path} ${field.name}`).toBeGreaterThanOrEqual(16);
  }
});

test('typing in the Chat: the mini player and the bottom bar step aside, the composer stays above the keyboard', async ({ page }) => {
  await openWorkspace(page, '/chat/c1');
  const composer = stage(page).getByRole('textbox', { name: 'Повідомлення', exact: true });
  await composer.tap();
  await expect(composer).toBeFocused();
  await expect(miniPlayer(page)).toBeHidden();
  await expect(navigation(page)).toBeHidden();
  // The keyboard takes ~45% of the screen.
  await page.setViewportSize({ width: 390, height: 450 });
  await expect(composer).toBeInViewport({ ratio: 1 });
  const log = stage(page).locator('[data-slot="chat-thread"] [data-slot="scroll-area"]');
  expect(await log.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(100);
  await composer.fill('Чернетка');
  // Keyboard down, focus elsewhere: everything is back, the draft too.
  await page.setViewportSize({ width: 390, height: 844 });
  await stage(page).getByRole('heading', { level: 3, name: 'Олексій Коваль' }).focus();
  await expect(miniPlayer(page)).toBeVisible();
  await expect(navigation(page)).toBeVisible();
  await expect(composer).toHaveValue('Чернетка');
});

test('typing in the Feed composer also frees the space; nothing else hides the bar', async ({ page }) => {
  await openWorkspace(page, '/');
  await stage(page).getByRole('textbox', { name: 'Що у вас нового?' }).tap();
  await expect(navigation(page)).toBeHidden();
  await stage(page).getByRole('button', { name: /^Подобається/ }).first().tap();
  await expect(navigation(page)).toBeVisible();
  await expect(miniPlayer(page)).toBeVisible();
});

test('the bottom bar shows no tooltips (its labels are visible)', async ({ page }) => {
  await openWorkspace(page, '/');
  await navigation(page).getByRole('link', { name: 'Музика', exact: true }).focus();
  await expect(navigation(page).getByRole('link', { name: 'Музика', exact: true })).toBeFocused();
  await expect(page.locator('[data-slot="tooltip-content"]').filter({ visible: true })).toHaveCount(0);
});

test.describe('safe areas (notch and home indicator, emulated through the DevTools protocol)', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };

  async function withInsets(page: Page) {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
  }

  test('the app shell: header below the notch, bottom bar items above the home indicator, the bar reaching the edge', async ({ page }) => {
    await withInsets(page);
    await openWorkspace(page, '/');
    const header = await page.locator('[data-slot="workspace-header"]').boundingBox();
    expect(header?.y).toBe(insets.top);
    const bar = await navigation(page).boundingBox();
    expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(844);
    for (const item of await navigation(page).getByRole('link').filter({ visible: true }).all()) {
      const box = await item.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844 - insets.bottom);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });

  test('landscape phone: the frame keeps clear of the notch on the side', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 21, left: 47, right: 47 } });
    await openWorkspace(page, '/');
    const navigationCell = await page.locator('[data-slot="workspace-navigation"]').boundingBox();
    expect(navigationCell?.x).toBe(47);
    expect(Math.round((navigationCell?.x ?? 0) + (navigationCell?.width ?? 0))).toBe(844 - 47);
  });

  test('Auth screens: the form starts below the notch and ends above the home indicator', async ({ page }) => {
    // Larger than the design padding (2.5rem top / 3rem bottom), so the insets must win.
    const large = { top: 64, bottom: 64, left: 0, right: 0 };
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: large });
    await page.goto('/login');
    const main = page.getByRole('main', { name: 'Вхід' });
    await expect(main).toBeVisible();
    const padding = await main.evaluate((element) => ({ top: parseFloat(getComputedStyle(element).paddingTop), bottom: parseFloat(getComputedStyle(element).paddingBottom) }));
    expect(padding).toEqual({ top: large.top, bottom: large.bottom });
  });
});
