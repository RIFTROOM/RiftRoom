import { expect, test, type Page } from '@playwright/test';
import { dock, expectEachModuleOnce, openWorkspace, stage, waitForWorkspace } from './helpers';

/*
 * The Infinite Rift as the global Workspace background (Stage 4 PR D2.5), checked in a real browser
 * without screenshots: layout, layering, lifecycle and inertness. On CI Chrome runs with
 * --disable-gpu, so the Rift settles on its static 2.5D fallback (no canvas); with a GPU it is one
 * WebGL canvas. Either way: one instance, never re-created.
 */

const background = (page: Page) => page.locator('[data-slot="workspace-background"]');
const hero = (page: Page) => page.locator('[data-slot="rift"][data-rift-variant="hero"]');

async function settled(page: Page) {
  await expect(hero(page)).not.toHaveAttribute('data-rift-status', 'probing', { timeout: 15_000 });
  await expect(hero(page)).not.toHaveAttribute('data-rift-status', 'loading', { timeout: 15_000 });
}

/** The background covers the whole viewport and the page does not scroll sideways. */
async function expectFullScreen(page: Page) {
  const viewport = page.viewportSize();
  const box = await background(page).boundingBox();
  expect(box).not.toBeNull();
  expect(box?.x).toBe(0);
  expect(box?.y).toBe(0);
  expect(box?.width).toBe(viewport?.width);
  expect(box?.height).toBe(viewport?.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
}

test.describe('Infinite Rift — global background', () => {
  test('one instance behind every Workspace route; never re-created by moves or history; at most one canvas', async ({ page }) => {
    await openWorkspace(page, '/');
    await settled(page);
    await expect(hero(page)).toHaveCount(1);
    await page.evaluate(() => {
      (window as unknown as { keptRift: Element | null }).keptRift = document.querySelector('[data-slot="rift"]');
    });
    const sameRift = () => page.evaluate(() => {
      const kept = (window as unknown as { keptRift: Element | null }).keptRift;
      return kept !== null && kept.isConnected && kept === document.querySelector('[data-slot="rift"]');
    });

    await dock(page).getByRole('button', { name: 'Відкрити чат у головній області' }).click();
    await waitForWorkspace(page, '/chat');
    for (const path of ['/chat/c1', '/music']) {
      await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: path === '/music' ? 'Музика' : 'Чат' }).click();
      await waitForWorkspace(page, path);
      expect(await sameRift()).toBe(true);
      await expect(page.locator('canvas')).toHaveCount(await page.locator('[data-rift-renderer="webgl"]').count());
    }
    await stage(page).getByRole('button', { name: 'Повернути музику на бічну панель' }).click();
    await waitForWorkspace(page, '/');
    await page.goBack();
    await waitForWorkspace(page, '/music');
    await page.goForward();
    await waitForWorkspace(page, '/');
    expect(await sameRift()).toBe(true);
    expect(await page.locator('canvas').count()).toBeLessThanOrEqual(1);
    await expectEachModuleOnce(page);
  });

  test('inert: hidden from assistive technology, never a pointer target, never focused', async ({ page }) => {
    await openWorkspace(page, '/');
    await settled(page);
    await expect(background(page)).toHaveAttribute('aria-hidden', 'true');
    expect(await background(page).evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
    // What is under the pointer in the empty Stage and in the gutters is the interface, not the Rift.
    const hits = await page.evaluate(() => {
      const points: [number, number][] = [
        [innerWidth * 0.7, innerHeight * 0.5],
        [innerWidth * 0.98, innerHeight * 0.98],
        [innerWidth * 0.5, 8],
      ];
      return points.map(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-slot="workspace-background"]') !== null);
    });
    expect(hits).toEqual([false, false, false]);
    // Clicking through the empty Stage does nothing harmful and keeps the layout.
    await page.mouse.click(1000, 450);
    await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.closest('[data-slot="workspace-background"]') === null)).toBe(true);
    }
  });

  test('soft focus: the background alone is blurred (3–5 px); header, navigation, Chat and Music stay sharp', async ({ page }) => {
    await openWorkspace(page, '/');
    await settled(page);
    const blur = await page.locator('[data-slot="workspace-background-focus"]').evaluate((element) => getComputedStyle(element).filter);
    const px = Number(/blur\(([\d.]+)px\)/.exec(blur)?.[1]);
    expect(px, blur).toBeGreaterThanOrEqual(3);
    expect(px, blur).toBeLessThanOrEqual(5);
    // No filter on any interactive element or any of its ancestors (a filter would blur it too).
    const blurred = await page.evaluate(() => {
      const found: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('header, nav, main, [data-slot="widget"], button, a, input, textarea')) {
        for (let node: HTMLElement | null = element; node; node = node.parentElement) {
          if (getComputedStyle(node).filter !== 'none') found.push(`${node.tagName}.${node.className}`.slice(0, 80));
        }
      }
      return found;
    });
    expect(blurred).toEqual([]);
    expect(await page.locator('[data-slot="workspace-background"] button, [data-slot="workspace-background"] a').count()).toBe(0);
  });

  test('panels stay on dark glass and keep their text over the Rift', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    for (const widget of await page.locator('[data-slot="widget"]').all()) {
      const style = await widget.evaluate((element) => getComputedStyle(element).backgroundColor);
      // Dark glass: translucent, but opaque enough for text over the brightest Rift light.
      const alpha = style.includes('/') ? style.slice(style.lastIndexOf('/') + 1).replace(')', '').trim() : (/rgba\(.*,\s*([\d.]+)\)$/.exec(style)?.[1] ?? '1');
      expect(Number(alpha), style).toBeGreaterThan(0.85);
      expect(Number(alpha), style).toBeLessThan(1);
    }
    await expect(stage(page).getByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeVisible();
  });
});

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport });

    test('the Rift fills the viewport behind the Workspace, no horizontal scroll; resize keeps it full', async ({ page }) => {
      await openWorkspace(page, '/');
      await settled(page);
      await expectFullScreen(page);
      await page.setViewportSize({ width: Math.round(viewport.width * 0.8), height: viewport.height });
      await expectFullScreen(page);
      await expect(hero(page)).toHaveCount(1);
    });
  });
}
