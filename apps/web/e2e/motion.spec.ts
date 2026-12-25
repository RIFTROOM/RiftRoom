import { expect, test, type Page } from '@playwright/test';
import { longestMotion, openWorkspace, player, settled, stage, startMusic } from './helpers';

/*
 * How pages change (DESIGN D-19). Animations are listed the moment the page appears, not watched by a clock.
 */

const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });

/** Runs an action and lists what has begun to move by the next frame: the slot it is in, and what moves. */
async function movedBy(page: Page, link: string) {
  return page.evaluate(async (name) => {
    const nav = document.querySelector('nav[aria-label="Основна навігація"]')!;
    [...nav.querySelectorAll('a')].find((element) => (element.getAttribute('aria-label') ?? element.textContent) === name)!.click();
    const seen = new Map<Element, string>();
    for (let frame = 0; frame < 12; frame += 1) {
      await new Promise(requestAnimationFrame);
      for (const animation of document.getAnimations()) {
        const target = (animation.effect as KeyframeEffect).target;
        if (target && animation instanceof CSSAnimation) seen.set(target, animation.animationName);
      }
    }
    return [...seen].map(([element, animation]) => ({ animation, slot: element.closest('[data-slot]')?.getAttribute('data-slot') ?? '', widget: element.matches('[data-slot="navigation-sidebar"], [data-slot="music-sidebar"], [data-slot="music-player"]') }));
  }, link);
}

test('a page comes in piece by piece; the sidebar and the player stay where they are', async ({ page }) => {
  await startMusic(page, '/');
  await expect(page.locator('html')).not.toHaveAttribute('data-intro');
  for (const [link, slot] of [['Чат', 'chat-page'], ['Музика', 'music-hero'], ['Головна', 'feed-post']] as const) {
    const moved = await movedBy(page, link);
    expect(moved.filter(({ animation }) => animation === 'motion-rise').length, link).toBeGreaterThan(3);
    expect(moved.map(({ slot: of }) => of).join(' '), link).toContain(slot === 'chat-page' ? 'chat' : slot);
    expect(moved.filter(({ widget }) => widget), link).toEqual([]);
    await settled(page);
  }
  await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
});

test('nothing is left behind: at rest no element is moved, faded or shrunk', async ({ page }) => {
  for (const path of ['/', '/chat/c1', '/music', '/music/library']) {
    await openWorkspace(page, path);
    const left = await stage(page).evaluate((main) =>
      [...main.querySelectorAll('*')]
        .filter((element) => element.checkVisibility())
        .filter((element) => {
          const { translate, scale } = getComputedStyle(element);
          return translate !== 'none' || scale !== 'none';
        })
        .map((element) => element.outerHTML.slice(0, 120)),
    );
    expect(left, path).toEqual([]);
  }
});

test('the plate of the menu lies under the open section, on every width', async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 800, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const [path, name] of [['/', 'Головна'], ['/chat', 'Чат']] as const) {
      await openWorkspace(page, path);
      const plate = (await rail(page).locator('[data-slot="active-plate"]').boundingBox())!;
      const link = (await rail(page).getByRole('link', { name, exact: true }).boundingBox())!;
      expect([plate.x, plate.y, plate.width, plate.height].map(Math.round), `${viewport.width} ${name}`).toEqual([link.x, link.y, link.width, link.height].map(Math.round));
    }
  }
});

test('a track moved in the queue slides to its place and keeps the focus', async ({ page }) => {
  await startMusic(page, '/music/queue');
  const down = page.getByRole('button', { name: 'Нижче в черзі: Northern Lights' });
  await down.focus();
  await page.keyboard.press('Enter');
  const slides = await page.evaluate(() => document.getAnimations().filter((animation) => !(animation instanceof CSSAnimation) && !(animation instanceof CSSTransition)).length);
  expect(slides).toBe(2);
  await settled(page);
  await expect(down).toBeFocused();
  await expect(stage(page).getByRole('list', { name: 'Черга' }).getByRole('listitem').nth(2)).toContainText('Northern Lights');
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('a page is there at once: nothing moves, not even beside the track that plays', async ({ page }) => {
    await startMusic(page, '/music/library');
    await expect(stage(page).locator('[data-slot="playing-bars"]')).toBeVisible();
    await rail(page).getByRole('link', { name: 'Чат' }).click();
    await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
    expect(await longestMotion(page)).toBeLessThanOrEqual(0.02);
  });
});
