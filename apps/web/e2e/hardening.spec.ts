import { expect, test, type Page } from '@playwright/test';
import { axeViolations, dock, openWorkspace, stage, visiblePlaybackControls } from './helpers';

/*
 * Stage 4.7 — responsive, accessibility and UX hardening (docs/implementation/RESPONSIVE_A11Y_HARDENING.md).
 * Regression tests for the defects the audit found, plus the route × viewport matrix. Geometry and
 * computed styles only — no screenshots, no timeouts: every step waits for what the user would see.
 */

const WORKSPACE_ROUTES = ['/', '/chat', '/chat/c1', '/music'] as const;
const OTHER_ROUTES = [
  { path: '/login', heading: 'Вхід' },
  { path: '/register', heading: 'Створення облікового запису' },
  // Opened directly (no registration / reset in progress) these two explain that there is nothing to do.
  { path: '/verify', heading: 'Немає що підтверджувати' },
  { path: '/forgot-password', heading: 'Відновлення пароля' },
  { path: '/reset-password', heading: 'Немає запиту на відновлення' },
  // Without a session /account sends the visitor to sign in (and back afterwards).
  { path: '/account', heading: 'Вхід' },
  { path: '/no-such-page', heading: 'Сторінку не знайдено' },
] as const;

const VIEWPORTS = [
  { width: 2560, height: 1440 },
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 430, height: 932 },
  { width: 390, height: 844 },
  { width: 320, height: 640 },
] as const;

/** Horizontal overflow of the page, and of every post / card that clips its content. */
async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const pageOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    // Content spilling out of a card is clipped by the feed's scroll area (no page overflow), but it
    // is cut off for the user: compare every descendant with its card.
    const cut: string[] = [];
    for (const card of document.querySelectorAll<HTMLElement>('[data-slot="feed-post"], [data-slot="post-composer"], [data-slot="friends-activity"][data-variant="panel"]')) {
      const box = card.getBoundingClientRect();
      for (const element of card.querySelectorAll<HTMLElement>('button, p, h3, a, span')) {
        if (!element.checkVisibility() || element.closest('.sr-only, ul[tabindex]')) continue;
        // Inside an ancestor that clips (`truncate` with its ellipsis) the overflow is intended.
        let clipped = false;
        for (let parent = element.parentElement; parent && parent !== card; parent = parent.parentElement) {
          if (getComputedStyle(parent).overflowX !== 'visible') clipped = true;
        }
        if (clipped) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.right > box.right + 1) cut.push(`${element.tagName} «${element.textContent?.slice(0, 30)}» +${Math.round(rect.right - box.right)}px`);
      }
    }
    return { page: pageOverflow, cut };
  });
}

test.describe('Every route × every viewport', () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.width}×${viewport.height}: no horizontal overflow, no errors, axe clean`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') problems.push(`console ${message.type()}: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('response', (response) => {
        if (response.status() >= 400) problems.push(`HTTP ${response.status()} ${response.url()}`);
      });

      for (const path of WORKSPACE_ROUTES) {
        await openWorkspace(page, path);
        const overflow = await horizontalOverflow(page);
        expect(overflow, path).toEqual({ page: 0, cut: [] });
        expect(await axeViolations(page), path).toEqual([]);
        expect(await visiblePlaybackControls(page), path).toBe(1);
      }
      for (const route of OTHER_ROUTES) {
        await page.goto(route.path);
        await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
        expect((await horizontalOverflow(page)).page, route.path).toBe(0);
        expect(await axeViolations(page), route.path).toEqual([]);
      }
      // No /favicon.ico 404 (or any other failed request) and nothing in the console.
      expect(problems).toEqual([]);
    });
  }
});

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });

test.describe('Navigation tooltips (portalled into the frame)', () => {
  // Reduced motion: overlays have no exit keyframes, so the previous item's tooltip is gone at once.
  test.use({ reducedMotion: 'reduce' });

  for (const { width, height, tooltip } of [
    { width: 1440, height: 900, tooltip: false }, // wide sidebar: the label is visible
    { width: 1024, height: 768, tooltip: true }, // compact rail: icons only — the tooltip names them
    { width: 768, height: 1024, tooltip: true },
  ]) {
    test(`${width}: a focused item ${tooltip ? 'shows' : 'shows no'} tooltip`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWorkspace(page, '/');
      await navigation(page).getByRole('link', { name: 'Головна', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(navigation(page).getByRole('link', { name: 'Музика', exact: true })).toBeFocused();
      const content = page.locator('[data-slot="tooltip-content"]');
      // Open (Radix mounts it) — but only visible where the label is not.
      await expect(content).toHaveCount(1);
      await expect(content).toHaveText(/Музика/);
      if (tooltip) await expect(content).toBeVisible();
      else await expect(content).toBeHidden();
    });
  }
});

test.describe('Focus indicators', () => {
  test('forced colours (Windows High Contrast): every focus-visible control has a real outline', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, forcedColors: 'active' });
    const page = await context.newPage();
    await openWorkspace(page, '/');
    // The first controls in order: navigation links, the profile, Now Playing, the composer, a post menu.
    for (let index = 0; index < 12; index++) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        const style = getComputedStyle(element);
        return { name: element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 30), outline: style.outlineStyle, width: style.outlineWidth };
      });
      expect(focused.outline, focused.name).not.toBe('none');
      expect(focused.width, focused.name).not.toBe('0px');
    }
    await context.close();
  });

  test('the Feed composer shows keyboard focus (its field is borderless inside the card)', async ({ page }) => {
    await openWorkspace(page, '/');
    const composer = stage(page).locator('[data-slot="post-composer"]');
    const shadow = () => composer.evaluate((element) => getComputedStyle(element).boxShadow);
    expect(await shadow()).toBe('none');
    await page.getByRole('button', { name: 'Відтворити' }).focus();
    // From the context panel back into the page: Shift+Tab would go elsewhere — focus the field directly
    // the way the keyboard does (focus-visible applies to text fields whatever the input modality).
    await stage(page).getByRole('textbox', { name: 'Що у вас нового?' }).focus();
    await expect.poll(shadow).not.toBe('none');
  });
});

test('Chat search: a click anywhere on the 44px pill focuses the field (not only on its 20px text line)', async ({ page }) => {
  await openWorkspace(page, '/chat');
  const field = stage(page).getByRole('searchbox', { name: 'Пошук розмов' });
  const box = await field.locator('xpath=..').boundingBox();
  if (!box) throw new Error('no search pill');
  expect(box.height).toBeGreaterThanOrEqual(44);
  await page.mouse.click(box.x + box.width / 2, box.y + 4);
  await expect(field).toBeFocused();
});

test.describe('Chat reflow', () => {
  test('a short viewport (≈ 200% zoom of 1280×900) keeps the messages visible; the page scrolls instead', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 450 });
    await openWorkspace(page, '/chat/c1');
    const log = stage(page).getByRole('log', { name: 'Повідомлення' });
    await expect(log.getByText('Привіт! Слухаєш цей альбом?')).toBeVisible();
    const logHeight = await stage(page).locator('[data-slot="chat-thread"] [data-slot="scroll-area"]').evaluate((element) => element.getBoundingClientRect().height);
    expect(logHeight).toBeGreaterThanOrEqual(120);
    // The composer is reachable: scrolled into view, it sits inside the viewport and above the mini player.
    const composer = stage(page).getByRole('textbox', { name: 'Повідомлення', exact: true });
    await composer.scrollIntoViewIfNeeded();
    await expect(composer).toBeInViewport();
    const composerBox = await composer.boundingBox();
    const miniBox = await page.getByRole('region', { name: 'Міні-плеєр' }).boundingBox();
    expect((composerBox?.y ?? 0) + (composerBox?.height ?? 0)).toBeLessThanOrEqual(miniBox?.y ?? 0);
  });

  test('200% text size: the conversation still shows messages', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openWorkspace(page, '/chat/c1');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    const area = stage(page).locator('[data-slot="chat-thread"] [data-slot="scroll-area"]');
    await expect.poll(() => area.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(150);
    expect((await horizontalOverflow(page)).page).toBe(0);
  });

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    test(`${viewport.width}×${viewport.height}: enough room — the page itself does not scroll (only its two lists)`, async ({ page }) => {
      await page.setViewportSize(viewport);
      for (const path of ['/chat', '/chat/c1']) {
        await openWorkspace(page, path);
        const overflow = await stage(page)
          .locator('[data-slot="chat-page"]')
          .evaluate((element) => ({ x: element.scrollWidth - element.clientWidth, y: element.scrollHeight - element.clientHeight }));
        expect(overflow, path).toEqual({ x: 0, y: 0 });
      }
    });
  }
});

test.describe('Feed at narrow widths', () => {
  test('320px: the listening-room post and the composer note fit and stay readable', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openWorkspace(page, '/');
    // The "only on this device" note is the honest disclosure of a local post: never cut to "Публіку…".
    const note = stage(page).locator('[data-slot="post-composer"]').getByText(/Публікується лише на цьому пристрої/);
    await expect(note).toBeVisible();
    expect(await note.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    // "Друзі зараз" stays on one line.
    const heading = stage(page).getByRole('heading', { level: 3, name: 'Друзі зараз' });
    const lineHeight = await heading.evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
    expect((await heading.boundingBox())?.height).toBeLessThanOrEqual(lineHeight + 1);
    const room = stage(page).getByRole('article').filter({ hasText: 'Нічна кімната' });
    await room.scrollIntoViewIfNeeded();
    await expect(room.getByRole('button', { name: /Переглянути кімнату/ })).toBeVisible();
    expect((await horizontalOverflow(page)).cut).toEqual([]);
  });

  test('a long word and a long post wrap inside the card at 320px and at 1440px', async ({ page }) => {
    const word = 'Надзвичайнодовгесловобезпробілів'.repeat(8);
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await openWorkspace(page, '/');
      const field = stage(page).getByRole('textbox', { name: 'Що у вас нового?' });
      await field.fill(`${word} ${'звичайний текст '.repeat(20)}`);
      await stage(page).getByRole('button', { name: 'Опублікувати' }).click();
      const post = stage(page).getByRole('article').filter({ hasText: word.slice(0, 40) });
      await expect(post).toBeVisible();
      expect(await post.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      expect(await horizontalOverflow(page)).toEqual({ page: 0, cut: [] });
    }
  });
});

test.describe('Resizing an open app (no reload)', () => {
  test('desktop → tablet → phone → desktop: the draft, the open conversation and one playback session survive', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    const composer = () => stage(page).getByRole('textbox', { name: 'Повідомлення', exact: true });
    await composer().fill('Чернетка, що переживе зміну ширини');
    await dock(page).getByRole('button', { name: 'Відтворити' }).click();
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 1023, height: 800 },
      { width: 767, height: 900 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(composer()).toHaveValue('Чернетка, що переживе зміну ширини');
      await expect(stage(page).getByRole('heading', { level: 3, name: 'Олексій Коваль' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Пауза' }).filter({ visible: true })).toHaveCount(1);
      expect(await visiblePlaybackControls(page)).toBe(1);
      expect((await horizontalOverflow(page)).page, `${viewport.width}`).toBe(0);
    }
  });
});
