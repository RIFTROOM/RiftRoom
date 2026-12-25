import { expect, test, type Page } from '@playwright/test';
import { dock, openWorkspace, player, stage, startMusic, waitForWorkspace } from './helpers';

/*
 * The app shell (D-18), checked by DOM geometry — no screenshots: the sidebar, the context panel and the player float
 * around the page as on the Music page (D-17); the Feed is the main content and fills it; no WebGL.
 */

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return box;
}

for (const viewport of [
  { width: 2560, height: 1440, sidebar: 222, panel: true },
  { width: 1920, height: 1080, sidebar: 222, panel: true },
  { width: 1440, height: 900, sidebar: 222, panel: true },
  { width: 1280, height: 720, sidebar: 222, panel: true },
  { width: 1024, height: 768, sidebar: 194, panel: false },
  { width: 768, height: 1024, sidebar: 72, panel: false },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('sidebar · page · context panel · player: apart from the edges and from each other, round, translucent', async ({ page }) => {
      await openWorkspace(page, '/');
      const sidebar = page.locator('[data-slot="navigation-sidebar"]');
      const nav = await boxOf(page, '[data-slot="navigation-sidebar"]');
      const bar = await boxOf(page, '[data-slot="music-player"]');
      const main = await boxOf(page, 'main');
      const feed = await boxOf(page, '[data-slot="feed"]');
      const edge = nav.x;
      expect(edge).toBeGreaterThanOrEqual(12);
      expect(edge).toBeLessThanOrEqual(22);
      expect(nav.y).toBeCloseTo(edge, 0);
      expect(nav.width).toBe(viewport.sidebar);
      expect(bar.x).toBeCloseTo(edge, 0);
      expect(viewport.width - bar.x - bar.width).toBeCloseTo(edge, 0);
      expect(viewport.height - bar.y - bar.height).toBeCloseTo(edge, 0);
      expect(bar.y - nav.y - nav.height).toBeCloseTo(14, 0);
      // The page is between them; the Feed fills it.
      expect(main.x).toBeGreaterThan(nav.x + nav.width + 14);
      expect(main.y + main.height).toBeCloseTo(nav.y + nav.height, 0);
      expect(Math.abs(feed.width - main.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(feed.y - main.y)).toBeLessThanOrEqual(1);
      const widgets = [sidebar, player(page)];
      if (viewport.panel) {
        const panel = (await dock(page).locator('..').boundingBox())!;
        expect(viewport.width - panel.x - panel.width).toBeCloseTo(edge, 0);
        expect([panel.y, panel.y + panel.height].map(Math.round)).toEqual([nav.y, nav.y + nav.height].map(Math.round));
        expect(panel.width).toBeGreaterThanOrEqual(286);
        expect(panel.x).toBeGreaterThan(main.x + main.width + 14);
        await expect(stage(page).getByRole('heading', { name: 'Друзі зараз' })).toBeHidden();
        widgets.push(dock(page).locator('..'));
      } else {
        // No room for the panel: the page takes the width, Friends Activity is a strip above the posts.
        await expect(dock(page)).toBeHidden();
        await expect(stage(page).getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeVisible();
      }
      for (const widget of widgets) {
        const style = await widget.evaluate((element) => {
          const { borderTopLeftRadius, backdropFilter, backgroundColor } = getComputedStyle(element);
          return { radius: parseFloat(borderTopLeftRadius), blur: backdropFilter, background: backgroundColor };
        });
        expect(style.radius).toBe(21);
        expect(style.blur).toContain('blur(30px)');
        expect(style.background).toMatch(/0\.\d+\)$/);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await expect(page.locator('canvas')).toHaveCount(0);
    });

    test('going to Music and back moves neither the sidebar nor the player', async ({ page }) => {
      await openWorkspace(page, '/');
      const before = [await boxOf(page, '[data-slot="navigation-sidebar"]'), await boxOf(page, '[data-slot="music-player"]')];
      await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Музика' }).click();
      await waitForWorkspace(page, '/music');
      expect([await boxOf(page, '[data-slot="music-sidebar"]'), await boxOf(page, '[data-slot="music-player"]')]).toEqual(before);
    });
  });
}

test('one cover behind the whole app: grey until something plays; other pages, sign-in included, keep it', async ({ page }) => {
  const cover = () =>
    page.locator('[data-slot="app-backdrop"]').evaluate((element) => [...element.querySelectorAll('img')].filter((image) => getComputedStyle(image).opacity === '1').map((image) => image.src));
  await openWorkspace(page, '/');
  expect(await cover()).toEqual([]);
  await startMusic(page, '/');
  await expect.poll(cover).toHaveLength(1);
  const [shown] = await cover();
  await page.locator('[data-slot="app-backdrop"]').evaluate((element) => element.setAttribute('data-same', ''));
  await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
  await waitForWorkspace(page, '/chat');
  expect(await cover()).toEqual([shown]);
  await page.getByRole('link', { name: /Увійти/ }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Вхід' })).toBeVisible();
  expect(await cover()).toEqual([shown]);
  await expect(page.locator('[data-slot="app-backdrop"][data-same]')).toHaveCount(1);
});

test.describe('Feed and module pages', () => {
  test('/chat and /music replace Home in the main area; Chat draft and Music session survive; Home returns', async ({ page }) => {
    await startMusic(page, '/');
    const feedBox = await boxOf(page, '[data-slot="feed"]');
    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Чат' }).click();
    await waitForWorkspace(page, '/chat');
    await stage(page).getByRole('button', { name: /Олексій Коваль/ }).click();
    await stage(page).getByRole('textbox', { name: 'Повідомлення' }).fill('чернетка');
    // The Chat page's content takes exactly the Feed's column. (Its box is wider by its side padding:
    // the page is a scroll container since Stage 4.7 and keeps that room for edge focus rings.)
    const chatBox = await stage(page)
      .locator('[data-slot="chat-page"]')
      .evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return { x: rect.x + parseFloat(style.paddingLeft), width: rect.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) };
      });
    expect(Math.abs(chatBox.x - feedBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(chatBox.width - feedBox.width)).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-slot="feed"]')).toHaveCount(0);

    await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: 'Музика' }).click();
    await waitForWorkspace(page, '/music');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await page.goBack();
    await waitForWorkspace(page, '/chat/c1');
    await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('чернетка');
    await page.reload();
    await waitForWorkspace(page, '/chat/c1');
    await stage(page).getByRole('button', { name: 'Закрити чат' }).click();
    await waitForWorkspace(page, '/');
    await expect(stage(page).getByRole('feed', { name: 'Стрічка' })).toBeVisible();
  });

  test('keyboard: like works, unavailable actions and sections are disabled and named "незабаром"', async ({ page }) => {
    await openWorkspace(page, '/');
    const first = stage(page).getByRole('feed').getByRole('article').first();
    const like = first.getByRole('button', { name: /^Подобається/ });
    await like.focus();
    await page.keyboard.press('Enter');
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(first.getByRole('button', { name: /Поділитися — незабаром/ })).toBeDisabled();
    const nav = page.getByRole('navigation', { name: 'Основна навігація' });
    for (const name of ['Пошук незабаром', 'Друзі незабаром', 'Збережене незабаром']) await expect(nav.getByRole('button', { name })).toBeDisabled();
  });

  test('neutral palette: no coloured (chromatic) text, border or background anywhere in the UI', async ({ page }) => {
    await openWorkspace(page, '/');
    const coloured = await page.evaluate(() => {
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs inside the page (page.evaluate): it cannot be hoisted out
      const chroma = (value: string) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value);
        if (m) return Math.max(+m[1]!, +m[2]!, +m[3]!) - Math.min(+m[1]!, +m[2]!, +m[3]!);
        const o = /oklch\([\d.]+\s+([\d.]+)/.exec(value);
        return o ? Math.round(+o[1]! * 1000) : 0;
      };
      const found: string[] = [];
      for (const element of document.querySelectorAll<HTMLElement>('body *')) {
        const style = getComputedStyle(element);
        for (const [name, value] of [['color', style.color], ['background', style.backgroundColor], ['border', style.borderTopColor]] as const) {
          // ≤ 0.01 OKLCH chroma (the faint graphite cast) is neutral; colour accents are far above.
          if (chroma(value) > 10) found.push(`${element.tagName}.${String(element.className).slice(0, 40)} ${name}=${value}`);
        }
      }
      return found.slice(0, 10);
    });
    expect(coloured).toEqual([]);
  });
});
