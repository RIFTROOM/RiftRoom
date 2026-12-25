import { expect, test, type Page } from '@playwright/test';
import { dock, openWorkspace, player, stage, waitForWorkspace } from './helpers';

/*
 * The Apple-inspired app shell (D-15), checked by DOM geometry — no screenshots: sidebar · main ·
 * context panel; the Feed is the main content and fills it; no empty zones; no WebGL.
 */

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`no box for ${selector}`);
  return box;
}

for (const viewport of [
  { width: 2560, height: 1440, sidebar: 248, panel: true },
  { width: 1920, height: 1080, sidebar: 248, panel: true },
  { width: 1440, height: 900, sidebar: 248, panel: true },
  { width: 1280, height: 720, sidebar: 248, panel: true },
  { width: 1024, height: 768, sidebar: 72, panel: true },
  { width: 768, height: 1024, sidebar: 72, panel: false },
]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('sidebar · main · context panel: full height, no gaps, the Feed fills the main area', async ({ page }) => {
      await openWorkspace(page, '/');
      const frame = await boxOf(page, '[data-slot="workspace-frame"]');
      const nav = await boxOf(page, '[data-slot="navigation-sidebar"]');
      const main = await boxOf(page, 'main');
      const feed = await boxOf(page, '[data-slot="feed"]');
      // Sidebar flush to the left edge, full height, at its width for this size.
      expect(nav.x).toBe(0);
      expect(nav.width).toBe(viewport.sidebar);
      expect(nav.height).toBe(frame.height);
      // The main area starts right after the sidebar (plus the page gutter); the Feed fills it.
      const gutter = viewport.width >= 1280 ? 40 : 24;
      expect(main.x).toBe(nav.width + gutter);
      expect(Math.abs(feed.width - main.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(feed.y - main.y)).toBeLessThanOrEqual(1);
      // Down to the bottom gutter — above the mini player where there is one (no context panel).
      const below = viewport.panel ? frame.height : ((await page.getByRole('region', { name: 'Міні-плеєр' }).boundingBox())?.y ?? frame.height);
      expect(main.y + main.height).toBe(below - 24);
      if (viewport.panel) {
        // The context panel closes the row on the right, from below the top bar to the bottom.
        const panel = await dock(page).boundingBox();
        if (!panel) throw new Error('no context panel');
        expect(Math.round(panel.x + panel.width)).toBe(viewport.width);
        // No gap: the panel starts where the main column (its gutter included) ends, past the hairline.
        expect(Math.abs(panel.x - (main.x + main.width + gutter) - 1)).toBeLessThanOrEqual(1);
        expect(Math.abs(panel.y - main.y)).toBeLessThanOrEqual(1);
        expect(panel.width).toBeGreaterThanOrEqual(viewport.width >= 1280 ? 319 : 299);
        // Now Playing on top, Friends Activity under it — one panel, no cards inside cards.
        const music = await dock(page).getByRole('heading', { name: 'Зараз грає', exact: true }).boundingBox();
        const friends = await dock(page).getByRole('heading', { level: 2, name: 'Друзі зараз' }).boundingBox();
        expect((friends?.y ?? 0) > (music?.y ?? 0)).toBe(true);
        await expect(stage(page).getByRole('heading', { name: 'Друзі зараз' })).toBeHidden();
      } else {
        // Tablet: no context panel — the main area takes the width; Now Playing is the mini player.
        expect(Math.round(main.x + main.width + gutter)).toBe(viewport.width);
        await expect(page.getByRole('region', { name: 'Міні-плеєр' })).toBeVisible();
        // …and Friends Activity a strip above the posts.
        await expect(stage(page).getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await expect(page.locator('canvas')).toHaveCount(0);
    });
  });
}

test.describe('Feed and module pages', () => {
  test('/chat and /music replace Home in the main area; Chat draft and Music session survive; Home returns', async ({ page }) => {
    await openWorkspace(page, '/');
    const feedBox = await boxOf(page, '[data-slot="feed"]');
    await dock(page).getByRole('button', { name: 'Відтворити' }).click();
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
