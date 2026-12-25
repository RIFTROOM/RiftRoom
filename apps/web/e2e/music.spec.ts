import { expect, test, type Locator, type Page } from '@playwright/test';
import { axeViolations, hiddenFocusables, moveTo, openWorkspace, player, stage, startMusic, visiblePlaybackControls, waitForWorkspace } from './helpers';

/*
 * The Music page (DESIGN D-17) in the demo: its frame by geometry and computed styles, its views by what the listener
 * does. Sound itself is checked by e2e-real (the fixture tracks are silence).
 */

const sections = (page: Page) => page.getByRole('navigation', { name: 'Розділи музики' }).filter({ visible: true });
const appNavigation = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
const view = (page: Page, name: string) => stage(page).getByRole('heading', { level: 3, name, exact: true });
const rows = (page: Page) => stage(page).getByRole('list', { name: 'Треки' }).getByRole('listitem');
const VIEWS = ['', '/library', '/liked', '/recent', '/search', '/queue', '/sound', '/now', '/lyrics', '/playlist-p1'];

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { ...box, right: box.x + box.width, bottom: box.y + box.height };
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Opacity of the cover behind the page: which one is shown and that it has faded in. */
const backdrop = (page: Page) =>
  page.locator('[data-slot="app-backdrop"]').evaluate((element) => ({
    live: element.dataset['live'],
    shown: [...element.querySelectorAll('img')].filter((image) => getComputedStyle(image).opacity === '1').map((image) => image.src),
  }));

test.describe('the frame', () => {
  for (const { width, height, side } of [
    { width: 2560, height: 1440, side: 222 },
    { width: 1440, height: 900, side: 222 },
    { width: 1024, height: 768, side: 194 },
    { width: 820, height: 1180, side: 72 },
  ]) {
    test(`${width}×${height}: the sidebar and the player float: apart from the edges and from each other, round, translucent`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openWorkspace(page, '/music');
      const bar = await boxOf(player(page));
      const sidebar = await boxOf(sections(page));
      const edge = bar.x;
      expect(edge).toBeGreaterThanOrEqual(12);
      expect(edge).toBeLessThanOrEqual(22);
      expect(width - bar.right).toBeCloseTo(edge, 0);
      expect(height - bar.bottom).toBeCloseTo(edge, 0);
      expect([sidebar.x, sidebar.y].map((value) => Math.round(value))).toEqual([Math.round(edge), Math.round(edge)]);
      expect(sidebar.width).toBe(side);
      expect(bar.y - sidebar.bottom).toBeCloseTo(14, 0);
      for (const widget of [player(page), sections(page)]) {
        const style = await widget.evaluate((element) => {
          const { borderTopLeftRadius, backdropFilter, backgroundColor } = getComputedStyle(element);
          return { radius: parseFloat(borderTopLeftRadius), blur: backdropFilter, background: backgroundColor };
        });
        expect(style.radius).toBeGreaterThanOrEqual(18);
        expect(style.blur).toContain('blur(30px)');
        expect(style.background).toMatch(/0\.\d+\)$/);
      }
      // The app's own navigation lies on the foot of the sidebar; the content starts to the right of it.
      const strip = await boxOf(appNavigation(page));
      expect(strip.x).toBeGreaterThanOrEqual(sidebar.x);
      expect(strip.right).toBeLessThanOrEqual(sidebar.right);
      expect(strip.bottom).toBeLessThanOrEqual(sidebar.bottom);
      expect((await boxOf(stage(page))).x).toBeGreaterThan(sidebar.right);
      expect(await noOverflow(page)).toBe(true);
    });
  }

  test('the background: grey until something plays, then the cover; the pause keeps it, the next track changes it', async ({ page }) => {
    await openWorkspace(page, '/music');
    expect(await backdrop(page)).toEqual({ live: 'false', shown: [] });
    await sections(page).getByRole('link', { name: 'Медіатека' }).click();
    await rows(page).first().getByRole('button', { name: /^Відтворити/ }).click();
    await expect.poll(async () => (await backdrop(page)).shown.length).toBe(1);
    const first = await backdrop(page);
    await player(page).getByRole('button', { name: 'Пауза' }).click();
    await expect(player(page).getByRole('button', { name: 'Відтворити' })).toBeVisible();
    expect(await backdrop(page)).toEqual(first);
    await player(page).getByRole('button', { name: 'Наступний трек' }).click();
    await expect.poll(async () => (await backdrop(page)).shown).not.toEqual(first.shown);
    await expect.poll(async () => (await backdrop(page)).shown.length).toBe(1);
  });

  test('every view: no axe violations over a cover, nothing hidden but focusable, one play control', async ({ page }) => {
    await startMusic(page, '/music');
    for (const path of VIEWS) {
      await moveTo(page, `/music${path}`);
      expect(await axeViolations(page), path).toEqual([]);
      expect(await hiddenFocusables(page), path).toEqual([]);
      expect(await visiblePlaybackControls(page), path).toBe(1);
      expect(await noOverflow(page), path).toBe(true);
    }
  });
});

test.describe('listening', () => {
  test('moving between the views, the Chat and Home does not interrupt the track', async ({ page }) => {
    await openWorkspace(page, '/music/library');
    await rows(page).filter({ hasText: 'Скляне місто' }).getByRole('button', { name: /^Відтворити/ }).click();
    await expect(rows(page).filter({ hasText: 'Скляне місто' }).getByRole('button', { name: /^Пауза/ })).toHaveAttribute('aria-current', 'true');
    const engine = await page.locator('[data-playback-engine]').getAttribute('data-playback-engine');
    for (const name of ['Улюблені', 'Черга', 'Звучання', 'Головна']) {
      await sections(page).getByRole('link', { name, exact: true }).click();
      await expect(sections(page).getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    }
    await appNavigation(page).getByRole('link', { name: 'Чат' }).click();
    await waitForWorkspace(page, '/chat');
    await expect(player(page).getByText('Скляне місто')).toBeVisible();
    await page.goBack();
    await waitForWorkspace(page, '/music');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await expect(page.locator('[data-playback-engine]')).toHaveAttribute('data-playback-engine', engine ?? '');
  });

  test('search by keyboard, clear, and the browser history', async ({ page }) => {
    await openWorkspace(page, '/music');
    const field = page.getByRole('searchbox', { name: 'Пошук треків' });
    await field.fill('orbit');
    await expect(page).toHaveURL(/\/music\/search$/);
    await expect(rows(page)).toHaveText([/Paper Planets/, /Night Bus Home/]);
    await expect(field).toBeFocused();
    await field.fill('');
    await expect(page).toHaveURL(/\/music$/);
    await sections(page).getByRole('link', { name: 'Медіатека' }).click();
    await expect(view(page, 'Медіатека')).toBeFocused();
    await expect(rows(page)).toHaveCount(8);
  });

  test('synced text: the sung line is in the middle and moves on; a line can be pressed; Escape closes', async ({ page }) => {
    await startMusic(page, '/music/library');
    await player(page).getByRole('button', { name: 'Текст треку' }).click();
    const text = stage(page).getByRole('region', { name: 'Текст треку' });
    const sung = text.locator('[aria-current="true"]');
    await text.getByRole('button').nth(6).click();
    await expect(sung).toHaveCount(1);
    await expect(sections(page)).toHaveCount(0);
    const offCentre = async () => {
      const [line, box] = [await boxOf(sung), await boxOf(text)];
      return Math.abs(line.y + line.height / 2 - (box.y + box.height / 2));
    };
    await expect.poll(offCentre).toBeLessThan(12);
    await text.getByRole('button').first().click();
    await expect(text.getByRole('button').first()).toHaveAttribute('aria-current', 'true');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    // From 0:32 the next line (0:34) comes by itself, into the middle.
    const position = player(page).getByRole('slider', { name: 'Позиція відтворення' });
    for (let second = 12; second < 32; second += 1) await position.press('ArrowRight');
    await expect(text.getByRole('button').nth(1)).toHaveAttribute('aria-current', 'true');
    await expect.poll(offCentre).toBeLessThan(12);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/music\/library$/);
  });

  test('the equalizer: a point follows the pointer and the arrows; a preset, an effect and a reload keep the setting', async ({ page }) => {
    await openWorkspace(page, '/music/sound');
    const band = stage(page).getByRole('slider', { name: '400 Гц', exact: true });
    const from = await boxOf(band);
    const graph = await boxOf(stage(page).locator('[data-slot="equalizer-graph"]'));
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, graph.y + 26, { steps: 4 });
    await page.mouse.up();
    await expect(band).toHaveAttribute('aria-valuenow', '12');
    expect((await boxOf(band)).y).toBeLessThan(from.y);
    await expect(stage(page).getByRole('combobox', { name: 'Профіль' })).toHaveValue('');
    await band.press('ArrowDown');
    await expect(band).toHaveAttribute('aria-valuetext', '+11,5 дБ');
    await stage(page).getByRole('combobox', { name: 'Профіль' }).selectOption({ label: 'Вокал' });
    await expect(band).toHaveAttribute('aria-valuenow', '2');
    await stage(page).getByRole('button', { name: 'Реверберація' }).click();
    await page.reload();
    await waitForWorkspace(page, '/music/sound');
    await expect(stage(page).getByRole('combobox', { name: 'Профіль' })).toHaveValue('vocal');
    await expect(stage(page).getByRole('button', { name: 'Реверберація' })).toHaveAttribute('aria-pressed', 'true');
    await stage(page).getByRole('button', { name: 'Скинути еквалайзер' }).click();
    await expect(band).toHaveAttribute('aria-valuenow', '0');
  });

  test('a playlist by keyboard alone: the dialog keeps the focus and gives it back', async ({ page }) => {
    await openWorkspace(page, '/music/library');
    const actions = stage(page).getByRole('button', { name: 'Дії з треком: Low Tide' });
    await actions.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Музика' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(actions).toBeFocused();
    await sections(page).getByRole('button', { name: 'Створити плейлист' }).press('Enter');
    await page.getByRole('dialog', { name: 'Новий плейлист' }).getByRole('textbox', { name: 'Назва плейлиста' }).fill('Нічна поїздка');
    await page.keyboard.press('Enter');
    await expect(view(page, 'Нічна поїздка')).toBeVisible();
    await expect(sections(page).getByRole('link', { name: 'Нічна поїздка' })).toHaveAttribute('aria-current', 'page');
    await expect(stage(page).getByText('Тут поки немає треків')).toBeVisible();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a cover changes at once and nothing keeps moving', async ({ page }) => {
    await startMusic(page, '/music/library');
    await expect.poll(async () => (await backdrop(page)).shown.length).toBe(1);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
