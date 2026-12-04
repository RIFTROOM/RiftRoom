import { expect, test } from '@playwright/test';
import { dock, openWorkspace, stage, waitForWorkspace } from './helpers';

/*
 * Social Feed UI (D-15, part 2/3) in the built app: the composer, post actions and Friends Activity —
 * from the keyboard, across widths. Demo data; posts published here live on this device until reload.
 */

test.describe('Composer', () => {
  test('keyboard: the empty post is refused; Ctrl+Enter publishes on top, marked local; focus stays; reload forgets it', async ({ page }) => {
    await openWorkspace(page, '/');
    const composer = stage(page).getByRole('region', { name: 'Нова публікація' });
    const field = composer.getByRole('textbox', { name: 'Що у вас нового?' });
    const feed = stage(page).getByRole('feed', { name: 'Стрічка' });
    await expect(feed.getByRole('article')).toHaveCount(6);

    await field.focus();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(composer.getByRole('alert')).toHaveText('Напишіть щось або додайте вкладення.');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toBeFocused();

    await page.keyboard.type('Нічний плейлист готовий');
    await expect(composer.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(feed.getByRole('article')).toHaveCount(7);
    const mine = feed.getByRole('article').first();
    await expect(mine.getByRole('heading', { level: 3, name: 'Гість' })).toBeVisible();
    await expect(mine).toContainText('Нічний плейлист готовий');
    await expect(mine).toContainText('лише на цьому пристрої');
    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();

    // Nothing was saved anywhere: a reload brings the demo feed back as it was.
    await page.reload();
    await waitForWorkspace(page, '/');
    await expect(stage(page).getByRole('feed', { name: 'Стрічка' }).getByRole('article')).toHaveCount(6);
  });

  test('attach the current track and a demo image; remove and cancel return focus to the field', async ({ page }) => {
    await openWorkspace(page, '/');
    const composer = stage(page).getByRole('region', { name: 'Нова публікація' });
    await composer.getByRole('button', { name: 'Додати поточний трек' }).click();
    await expect(composer).toContainText('Midnight Echo');
    await composer.getByRole('button', { name: 'Прибрати вкладення' }).click();
    await expect(composer.getByRole('textbox')).toBeFocused();
    await composer.getByRole('button', { name: 'Додати демо-зображення' }).click();
    await expect(composer).toContainText('Демо-зображення');
    await composer.getByRole('button', { name: 'Скасувати' }).click();
    await expect(composer).not.toContainText('Демо-зображення');
    await expect(composer.getByRole('textbox')).toBeFocused();
  });
});

test.describe('Post actions', () => {
  test('menu from the keyboard: hide → "Повернути" focused; undo → menu button focused; Escape closes', async ({ page }) => {
    await openWorkspace(page, '/');
    const first = stage(page).getByRole('feed').getByRole('article').first();
    const trigger = first.getByRole('button', { name: /^Дії з постом/ });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Копіювати посилання незабаром' })).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'Сховати пост' }).press('Enter');
    const undo = first.getByRole('button', { name: 'Повернути' });
    await expect(undo).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(first.getByRole('button', { name: /^Дії з постом/ })).toBeFocused();
  });

  test('a listening-room post: room, host, participants, track; viewing is honestly "незабаром", no "Join"', async ({ page }) => {
    await openWorkspace(page, '/');
    const room = stage(page).getByRole('article').filter({ hasText: 'Нічна кімната' });
    await expect(room).toContainText('Веде Ірина');
    await expect(room).toContainText('6 учасників');
    await expect(room).toContainText('Northern Lights');
    await expect(room.getByRole('button', { name: /Переглянути кімнату/ })).toBeDisabled();
    await expect(room.getByRole('button', { name: /Приєднатися/ })).toHaveCount(0);
  });
});

test.describe('Friends Activity', () => {
  test('desktop: in the context panel under Now Playing, labelled demo; stays there on /chat and /music', async ({ page }) => {
    await openWorkspace(page, '/');
    const friends = dock(page).getByRole('region', { name: 'Друзі зараз' });
    await expect(friends).toContainText('Демо-статуси, не в реальному часі');
    await expect(friends.getByRole('listitem')).toHaveCount(4);
    await expect(friends.getByRole('listitem').first()).toContainText('Ірина Бондар, у мережі');
    await expect(friends.getByRole('button')).toHaveCount(0);
    for (const path of ['/chat', '/music']) {
      await page.getByRole('navigation', { name: 'Основна навігація' }).getByRole('link', { name: path === '/chat' ? 'Чат' : 'Музика' }).click();
      await waitForWorkspace(page, path);
      await expect(dock(page).getByRole('region', { name: 'Друзі зараз' })).toBeVisible();
    }
  });

  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
  ]) {
    test(`${viewport.width}×${viewport.height}: shown once (panel or strip), the strip scrolls by itself, no page overflow`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await openWorkspace(page, '/');
      const visible = page.getByRole('heading', { name: 'Друзі зараз' }).filter({ visible: true });
      await expect(visible).toHaveCount(1);
      if (viewport.width < 1024) {
        const strip = stage(page).getByRole('list', { name: 'Друзі зараз' });
        await strip.focus();
        await page.keyboard.press('ArrowRight');
        await expect.poll(() => strip.evaluate((list) => list.scrollLeft)).toBeGreaterThan(0);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    });
  }
});
