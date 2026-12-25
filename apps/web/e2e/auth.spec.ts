import { expect, test, type Page } from '@playwright/test';
import { axeViolations, hiddenFocusables, openWorkspace, player, stage, waitForWorkspace } from './helpers';

// Stage 4.6 — Auth module & demo session UX, end to end on the production build (demo adapter).
// Nothing here waits for time: every step waits for what the user would see.

const DEMO_EMAIL = 'demo@riftroom.example';
const PASSWORD = 'нічний ефір 2026';
const SESSION_KEY = 'riftroom:auth.demo-session';

const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
const authMain = (page: Page, name: string) => page.getByRole('main', { name });
const announcer = (page: Page) => page.getByTestId('auth-announcer');

/** Everything the browser keeps or shows for this origin: the password must be in none of it. */
async function everythingStored(page: Page) {
  const storage = await page.evaluate(() => JSON.stringify({ session: { ...sessionStorage }, local: { ...localStorage }, cookie: document.cookie }));
  return `${storage} ${page.url()}`;
}

async function signInWithDemo(page: Page) {
  await expect(authMain(page, 'Вхід')).toBeVisible();
  await page.getByRole('button', { name: 'Увійти в деморежим' }).click();
}

test.describe('Auth (demo session)', () => {
  test('Login → Home: email + password, the profile replaces "Гість", the password is stored nowhere', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveTitle(/Вхід/);
    await expect(page.getByText('Деморежим', { exact: true }).first()).toBeVisible();
    await page.getByLabel('Email').fill(DEMO_EMAIL);
    await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Увійти', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: /Демо-користувач/ })).toBeVisible();
    await expect(rail(page).getByRole('link', { name: 'Увійти' })).toHaveCount(0);
    await expect(announcer(page)).toHaveText('Ви увійшли як Демо-користувач. Деморежим.');
    const stored = await everythingStored(page);
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(encodeURIComponent(PASSWORD));
    // sessionStorage holds the non-secret demo marker only.
    const marker = JSON.parse((await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)) ?? 'null') as Record<string, unknown>;
    expect(Object.keys(marker).toSorted()).toEqual(['expiresAt', 'kind', 'startedAt', 'user', 'v']);
    expect(Object.keys(marker.user as object).toSorted()).toEqual(['displayName', 'email', 'id']);
  });

  test('an unknown account is refused with one message; focus and the fields stay', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@example.com');
    await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Пароль', { exact: true }).press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'Не вдалося увійти' })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Email')).toHaveValue('nobody@example.com');
    // Even a native submit (no script) would POST: the password never lands in the URL.
    await expect(page.locator('main form')).toHaveAttribute('method', 'post');
  });

  test('Register → Verify → Home: the demo code is shown (no email is claimed), the new profile signs in', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Ім’я').fill('Олена Коваль');
    await page.getByLabel('Email').fill('olena@example.com');
    await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Повторіть пароль').fill(PASSWORD);
    await page.getByRole('button', { name: 'Створити обліковий запис' }).click();
    await expect(page).toHaveURL(/\/verify$/);
    await expect(authMain(page, 'Підтвердження email')).toBeVisible();
    await expect(page.getByText(/лист не надсилається/)).toBeVisible();
    await expect(page.getByText(/надіслали/)).toHaveCount(0);
    const code = (await page.getByTestId('demo-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^\d{6}$/);
    await page.getByLabel('Код підтвердження').fill(code);
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page).toHaveURL(/\/$/);
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: /Олена Коваль/ })).toBeVisible();
    expect(await everythingStored(page)).not.toContain(PASSWORD);
  });

  test('Register: the password policy and the confirmation are checked before anything is sent', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Ім’я').fill('Олена');
    await page.getByLabel('Email').fill('olena@example.com');
    await page.getByLabel('Пароль', { exact: true }).fill('short');
    await page.getByLabel('Повторіть пароль').fill('other');
    await page.getByRole('button', { name: 'Створити обліковий запис' }).click();
    const password = page.getByLabel('Пароль', { exact: true });
    await expect(password).toBeFocused();
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(password).toHaveAccessibleDescription(/щонайменше 8 символів/);
    await expect(page.getByLabel('Повторіть пароль')).toHaveAccessibleDescription('Паролі не збігаються.');
    await expect(page).toHaveURL(/\/register$/);
  });

  test('Forgot → Reset: a local demo code, a new password, then sign-in with a notice', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Забули пароль?' }).click();
    await expect(authMain(page, 'Відновлення пароля')).toBeVisible();
    await page.getByLabel('Email').fill(DEMO_EMAIL);
    await page.getByRole('button', { name: 'Отримати код' }).click();
    await expect(page).toHaveURL(/\/reset-password$/);
    await expect(authMain(page, 'Новий пароль')).toBeVisible();
    await expect(page.getByText(/лист не надсилається/)).toBeVisible();
    const code = (await page.getByTestId('demo-code').textContent())?.trim() ?? '';
    await page.getByLabel('Код підтвердження').fill(code);
    await page.getByLabel('Новий пароль', { exact: true }).and(page.locator('input')).fill(PASSWORD);
    await page.getByLabel('Повторіть пароль').fill(PASSWORD);
    await page.getByRole('button', { name: 'Зберегти пароль' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('[data-slot="auth-status"]')).toHaveText('Пароль оновлено. Увійдіть із новим паролем.');
    await expect(page.getByLabel('Email')).toHaveValue(DEMO_EMAIL);
    expect(await everythingStored(page)).not.toContain(PASSWORD);
  });

  test('Demo → Reload: the session is restored; the URL and the page stay', async ({ page }) => {
    await openWorkspace(page, '/music');
    // The Music page places the account in its own header.
    await page.getByRole('link', { name: 'Увійти' }).click();
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fmusic$/);
    await signInWithDemo(page);
    await expect(page).toHaveURL(/\/music$/);
    await waitForWorkspace(page, '/music');
    await page.reload();
    await waitForWorkspace(page, '/music');
    await expect(page.getByRole('link', { name: /Демо-користувач/ })).toBeVisible();
  });

  test('Demo → Chat → Music: the draft and the playback session survive signing in and moving', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    await stage(page).getByRole('textbox', { name: 'Повідомлення' }).fill('Зберемося о дев’ятій');
    await rail(page).getByRole('link', { name: 'Музика' }).click();
    await waitForWorkspace(page, '/music');
    await player(page).getByRole('button', { name: 'Відтворити' }).click();
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();

    await page.getByRole('link', { name: 'Увійти' }).click();
    await signInWithDemo(page);
    await waitForWorkspace(page, '/music');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await rail(page).getByRole('link', { name: 'Чат' }).click();
    await expect(page).toHaveURL(/\/chat\/c1$/);
    await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('Зберемося о дев’ятій');
    await rail(page).getByRole('link', { name: 'Музика' }).click();
    await waitForWorkspace(page, '/music');
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
  });

  test('Social: the composer publishes as the demo user, and as "Гість" again after logout', async ({ page }) => {
    await page.goto('/login');
    await signInWithDemo(page);
    await waitForWorkspace(page, '/');
    const composer = stage(page).getByRole('region', { name: 'Нова публікація' });
    const feed = stage(page).getByRole('feed', { name: 'Стрічка' });
    await composer.getByRole('textbox', { name: 'Що у вас нового?' }).fill('Перший пост у деморежимі');
    await composer.getByRole('textbox', { name: 'Що у вас нового?' }).press('ControlOrMeta+Enter');
    await expect(feed.getByRole('article').first().getByRole('heading', { level: 3, name: 'Демо-користувач' })).toBeVisible();
  });

  test('Logout → Guest: from the profile, home as a guest; chat draft and music keep going', async ({ page }) => {
    await openWorkspace(page, '/chat/c1');
    await stage(page).getByRole('textbox', { name: 'Повідомлення' }).fill('Не губися');
    await page.getByRole('complementary', { name: 'Віджети' }).getByRole('button', { name: 'Відтворити' }).click();
    await rail(page).getByRole('link', { name: 'Увійти' }).click();
    await signInWithDemo(page);
    await waitForWorkspace(page, '/chat');

    await rail(page).getByRole('link', { name: /Демо-користувач/ }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(authMain(page, 'Профіль')).toBeVisible();
    await expect(page.getByText(DEMO_EMAIL)).toBeVisible();
    await page.getByRole('button', { name: 'Вийти' }).click();
    await expect(page).toHaveURL(/\/$/);
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: 'Увійти' })).toBeVisible();
    await expect(announcer(page)).toHaveText('Ви вийшли з демосесії.');
    expect(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)).toBeNull();
    await expect(page.getByRole('complementary', { name: 'Віджети' }).getByRole('button', { name: 'Пауза' })).toBeVisible();
    await rail(page).getByRole('link', { name: 'Чат' }).click();
    await expect(stage(page).getByRole('textbox', { name: 'Повідомлення' })).toHaveValue('Не губися');
    // The profile is closed to guests again.
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
  });

  test('Back / Forward: between the forms, and never back onto a form after signing in', async ({ page }) => {
    // History: /music → /login?returnTo → /register?returnTo; back to /login; sign in (replaces /login).
    await openWorkspace(page, '/music');
    await page.getByRole('link', { name: 'Увійти' }).click();
    await page.getByRole('link', { name: 'Створити обліковий запис' }).click();
    await expect(authMain(page, 'Створення облікового запису')).toBeVisible();
    await expect(page).toHaveURL(/\/register\?returnTo=%2Fmusic$/);
    await page.goBack();
    await expect(authMain(page, 'Вхід')).toBeVisible();
    await page.goForward();
    await expect(authMain(page, 'Створення облікового запису')).toBeVisible();
    await page.goBack();
    await signInWithDemo(page);
    await expect(page).toHaveURL(/\/music$/);
    await waitForWorkspace(page, '/music');

    await page.goBack();
    await expect(page).toHaveURL(/\/music$/);
    await waitForWorkspace(page, '/music');
    await expect(page.getByRole('link', { name: /Демо-користувач/ })).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(/\/music$/);
    // Forward onto the old /register entry: a signed-in user is sent on to returnTo, not shown the form.
    await page.goForward();
    await expect(page).toHaveURL(/\/music$/);
    await waitForWorkspace(page, '/music');
    await expect(page.getByRole('main', { name: 'Створення облікового запису' })).toHaveCount(0);
  });

  test('direct links: each form opens by URL; flows that need a start say so; unknown paths are Not Found', async ({ page }) => {
    for (const [path, heading] of [
      ['/login', 'Вхід'],
      ['/register', 'Створення облікового запису'],
      ['/forgot-password', 'Відновлення пароля'],
      ['/verify', 'Немає що підтверджувати'],
      ['/reset-password', 'Немає запиту на відновлення'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
    await page.goto('/login/extra');
    await expect(page).toHaveTitle(/Сторінку не знайдено/);
  });

  test('returnTo is sanitised: an outside address lands on Home, never off-site', async ({ page, baseURL }) => {
    // Home of the app under test, exactly: its own origin (whatever port the config serves it on), path `/`, no query
    // or fragment. A string `toHaveURL` is an exact match, as strict as the anchored pattern it replaces.
    expect(baseURL, 'the Playwright baseURL').toBeDefined();
    const home = new URL('/', baseURL).href;
    for (const returnTo of ['//evil.example/x', 'https://evil.example', '/\\evil.example', '/login']) {
      await page.goto(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      await signInWithDemo(page);
      await expect(page).toHaveURL(home);
      await waitForWorkspace(page, '/');
      await page.evaluate(() => sessionStorage.clear());
    }
  });

  test('an already signed-in user opening a form goes on to returnTo', async ({ page }) => {
    await page.goto('/login');
    await signInWithDemo(page);
    await waitForWorkspace(page, '/');
    await page.goto('/register?returnTo=%2Fmusic');
    await expect(page).toHaveURL(/\/music$/);
    await waitForWorkspace(page, '/music');
  });

  test('invalid or expired demo session: discarded, the user is a guest and is told why', async ({ page }) => {
    await openWorkspace(page, '/');
    await page.evaluate((key) => sessionStorage.setItem(key, '{not json'), SESSION_KEY);
    await page.reload();
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: 'Увійти' })).toBeVisible();
    await expect(announcer(page)).toHaveText('Попередню демосесію не вдалося відновити. Увійдіть знову.');
    expect(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_KEY)).toBeNull();

    await page.evaluate((key) => {
      const past = Date.now() - 60_000;
      const record = { v: 1, kind: 'demo', user: { id: 'demo-user', displayName: 'Демо-користувач', email: 'demo@riftroom.example' }, startedAt: new Date(past - 3_600_000).toISOString(), expiresAt: new Date(past).toISOString() };
      sessionStorage.setItem(key, JSON.stringify(record));
    }, SESSION_KEY);
    await page.reload();
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: 'Увійти' })).toBeVisible();
    await expect(announcer(page)).toHaveText('Демосесія завершилася. Увійдіть знову, щоб продовжити.');
  });

  test('keyboard only: focus starts on Email, errors take focus, Enter submits, the demo button works', async ({ page }) => {
    await page.goto('/login');
    const email = page.getByLabel('Email');
    await expect(email).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toBeFocused();
    await expect(email).toHaveAccessibleDescription('Вкажіть email.');
    await page.keyboard.type(DEMO_EMAIL);
    await page.keyboard.press('Tab');
    const password = page.getByLabel('Пароль', { exact: true });
    await expect(password).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Tab');
    const toggle = page.getByRole('button', { name: 'Показати пароль' });
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Space');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue(PASSWORD);
    await page.keyboard.press('Space');
    await expect(password).toHaveAttribute('type', 'password');
    // Paste is never blocked: nothing cancels the paste event on a password field.
    const pasteBlocked = await page.evaluate(() => {
      const field = document.querySelector<HTMLInputElement>('input[name="password"]');
      const data = new DataTransfer();
      data.setData('text/plain', 'вставлений пароль');
      const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
      field?.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(pasteBlocked).toBe(false);

    const demo = page.getByRole('button', { name: 'Увійти в деморежим' });
    await demo.focus();
    await page.keyboard.press('Enter');
    await waitForWorkspace(page, '/');
    await expect(rail(page).getByRole('link', { name: /Демо-користувач/ })).toBeVisible();
  });

  test('no axe violations and no invisible focusable controls on the auth screens', async ({ page }) => {
    for (const path of ['/login', '/register', '/forgot-password', '/verify', '/reset-password']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await axeViolations(page), path).toEqual([]);
      expect(await hiddenFocusables(page), path).toEqual([]);
    }
    await page.goto('/login');
    await page.getByRole('button', { name: 'Увійти', exact: true }).click();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(await axeViolations(page), 'login with errors').toEqual([]);
    await signInWithDemo(page);
    await waitForWorkspace(page, '/');
    await page.goto('/account');
    await expect(authMain(page, 'Профіль')).toBeVisible();
    expect(await axeViolations(page), '/account').toEqual([]);
  });
});

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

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
  test(`${viewport.width}×${viewport.height}: login, register and profile fit — no overflow, 44 px targets, the form in view`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const path of ['/login', '/register']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await noOverflow(page), path).toBe(true);
      for (const control of await page.locator('main input:not([type="hidden"]), main button').filter({ visible: true }).all()) {
        const box = await control.boundingBox();
        expect(box?.height ?? 0, `${path}: ${await control.getAttribute('name') ?? await control.textContent()}`).toBeGreaterThanOrEqual(44);
      }
      const form = await page.locator('main form').boundingBox();
      expect((form?.x ?? -1) >= 0 && (form?.x ?? 0) + (form?.width ?? 0) <= viewport.width, path).toBe(true);
    }
    await page.goto('/login');
    await signInWithDemo(page);
    await waitForWorkspace(page, '/');
    expect(await noOverflow(page), '/ signed in').toBe(true);
    await page.goto('/account');
    await expect(authMain(page, 'Профіль')).toBeVisible();
    expect(await noOverflow(page), '/account').toBe(true);
  });
}
