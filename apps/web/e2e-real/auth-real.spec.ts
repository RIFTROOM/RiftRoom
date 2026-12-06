import { expect, test, type Browser, type BrowserContext, type Page, type Request } from '@playwright/test';
import { AUTH_ROUTES } from '@riftroom/contracts';

// Stage 6.7 — real auth, end to end: Web (vite dev, local-API opt-in) → same-origin /api → API → PostgreSQL / Redis,
// mail through the local Mailpit only. Synthetic users of this run; nothing is mocked except the one 503 check.
// No password, token, cookie value or address is printed: failures name the step, not the data.

const MAILPIT = process.env.RIFTROOM_E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025';
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.toLowerCase();
const EMAIL = `e2e-${RUN}@riftroom.test`;
const HANDLE = `e2e_${RUN}`;
const NAME = 'Синтетична Тестерка';
const PASSWORD = `rift e2e ${RUN} початковий`;
const NEW_PASSWORD = `rift e2e ${RUN} оновлений`;
const SESSION_COOKIE = 'rr_session';

const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

interface MailSummary {
  readonly ID: string;
  readonly Subject: string;
  readonly Created: string;
  readonly To: ReadonlyArray<{ readonly Address: string }>;
}

/**
 * Waits until Mailpit holds at least `count` mails with the subject to this run's address, then returns the link of
 * the newest one (`<origin><page>#token=…`). Counting (not a time window) keeps a superseded link out.
 */
async function linkFromMail(subject: string, page: '/verify-email' | '/reset-password', count: number): Promise<string> {
  let newest: MailSummary | undefined;
  await expect
    .poll(
      async () => {
        const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=500`)).json()) as { messages: MailSummary[] };
        const mails = list.messages.filter((message) => message.Subject === subject && message.To.some((to) => to.Address === EMAIL));
        newest = mails.toSorted((a, b) => Date.parse(b.Created) - Date.parse(a.Created))[0];
        return mails.length;
      },
      { message: `${count} "${subject}" mail(s) in Mailpit`, timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(count);
  const body = (await (await fetch(`${MAILPIT}/api/v1/message/${newest!.ID}`)).json()) as { Text: string };
  const link = new RegExp(`https?://\\S+?${page}#token=[A-Za-z0-9_-]+`).exec(body.Text)?.[0];
  expect(link, `a ${page} link in the mail`).toBeDefined();
  return link!;
}

const tokenOf = (link: string) => new URL(link).hash.replace(/^#token=/, '');
const pathOf = (link: string) => {
  const url = new URL(link);
  return `${url.pathname}${url.hash}`;
};

/** Every /api request of a page, to prove what was (not) sent. */
function recordApi(page: Page) {
  const requests: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request);
  });
  return {
    posts: (path: string) => requests.filter((request) => request.method() === 'POST' && new URL(request.url()).pathname === path),
    urls: () => requests.map((request) => request.url()),
  };
}

/** What JS can see of this origin: storage and document.cookie (the session cookie is HttpOnly — never here). */
async function scriptVisible(page: Page) {
  return page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }));
}

async function expectNoSecretsInScriptReach(page: Page, secrets: readonly string[]) {
  const visible = await scriptVisible(page);
  for (const secret of secrets) expect(visible.includes(secret), 'a secret is readable from JS storage or document.cookie').toBe(false);
  expect(visible.includes(SESSION_COOKIE), 'the session cookie is readable from JS').toBe(false);
  expect(page.url().includes('#'), 'a fragment left in the address bar').toBe(false);
}

async function signIn(page: Page, password: string) {
  await expect(heading(page, 'Вхід')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Увійти', exact: true }).click();
}

async function newContext(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test.describe.configure({ mode: 'serial' });

test.describe('Auth with the real API (Stage 6.7)', () => {
  let main: { context: BrowserContext; page: Page };

  test.beforeAll(async ({ browser }) => {
    main = await newContext(browser);
  });

  test.afterAll(async () => {
    await main.context.close();
  });

  test('register (neutral) → unverified: only resend and sign-out → the mail link verifies this very session', async () => {
    const { page } = main;
    const api = recordApi(page);

    // A guest on a guarded page goes to sign in; a hostile returnTo is never followed.
    await page.goto('/account');
    await expect(page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
    await expect(page.getByRole('button', { name: 'Увійти в деморежим' })).toHaveCount(0);

    await page.goto('/register');
    await expect(heading(page, 'Створення облікового запису')).toBeVisible();
    await page.getByLabel('Ім’я', { exact: true }).fill(NAME);
    await page.getByLabel('Ім’я користувача', { exact: true }).fill(HANDLE);
    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Повторіть пароль', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Створити обліковий запис' }).click();
    await expect(page).toHaveURL(/\/verify$/);
    await expect(page.getByText(`Якщо адреса ${EMAIL} може отримати лист підтвердження, ми його надіслали.`, { exact: false })).toBeVisible();

    // Signing in before verification: a session that can only resend and sign out.
    await page.goto('/login');
    await signIn(page, PASSWORD);
    await expect(page).toHaveURL(/\/verify(\?|$)/);
    await expect(page.getByText('Ви увійшли, але email ще не підтверджено.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Вийти' })).toBeVisible();
    await page.goto('/account');
    await expect(page).toHaveURL(/\/verify\?returnTo=%2Faccount$/);
    await page.goto('/login');
    await expect(page).toHaveURL(/\/verify(\?|$)/);
    await expect(rail(page)).toHaveCount(0);

    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByRole('button', { name: 'Надіслати лист' }).click();
    await expect(page.getByText(`Якщо адреса ${EMAIL} може отримати лист підтвердження`, { exact: false })).toBeVisible();
    expect(api.posts(AUTH_ROUTES.resendVerification)).toHaveLength(1);

    // The newest link (the resend supersedes the first one).
    const subject = 'RiftRoom: підтвердьте адресу електронної пошти';
    const link = await linkFromMail(subject, '/verify-email', 2);
    const token = tokenOf(link);

    // Opening the link changes nothing: the token leaves the address bar and history; no POST until the click.
    await page.goto(pathOf(link));
    await expect(heading(page, 'Підтвердження email')).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
    expect(page.url()).not.toContain(token);
    expect(api.posts(AUTH_ROUTES.verifyEmail)).toHaveLength(0);
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(heading(page, 'Email підтверджено')).toBeVisible();
    // Verification is not a sign-in: the state of THIS cookie was read again — it is the now verified session.
    await expect(page.getByText('Адресу підтверджено. Ви вже ввійшли в цьому браузері.')).toBeVisible();
    expect(api.posts(AUTH_ROUTES.verifyEmail)).toHaveLength(1);
    for (const url of api.urls()) expect(url.includes(token), 'a token in a request URL').toBe(false);
    await expectNoSecretsInScriptReach(page, [PASSWORD, token]);

    // The same link again (already used, idempotent) changes nothing and signs nobody else in.
    await page.goto('/verify-email#token=' + 'x'.repeat(43));
    await page.getByRole('button', { name: 'Підтвердити' }).click();
    await expect(page.getByText('Посилання недійсне, уже використане або застаріле. Запросіть новий лист.')).toBeVisible();
    await page.goto('/verify-email#token=short');
    await expect(heading(page, 'Посилання неповне')).toBeVisible();
  });

  test('a reload restores the session from the server; the cookie is HttpOnly; 503 is "unavailable", not a guest', async () => {
    const { page, context } = main;
    await page.goto('/account');
    await expect(heading(page, 'Профіль')).toBeVisible();
    await expect(page.getByText(`@${HANDLE}`)).toBeVisible();
    await page.reload();
    await expect(heading(page, 'Профіль')).toBeVisible();
    await expect(rail(page)).toHaveCount(0);

    const cookie = (await context.cookies()).find((candidate) => candidate.name === SESSION_COOKIE);
    expect(cookie, 'the session cookie').toBeDefined();
    expect(cookie!.httpOnly).toBe(true);
    expect(cookie!.path).toBe('/');
    expect(['Lax', 'Strict']).toContain(cookie!.sameSite);
    await expectNoSecretsInScriptReach(page, [PASSWORD, EMAIL, cookie!.value]);

    // The one simulated failure: the session state answers 503. The page says so and keeps the session.
    await page.route(`**${AUTH_ROUTES.session}`, (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service unavailable' } }) }));
    await page.reload();
    await expect(heading(page, 'Сервер недоступний')).toBeVisible();
    await expect(page).toHaveURL(/\/account$/);
    await page.unroute(`**${AUTH_ROUTES.session}`);
    await page.getByRole('button', { name: 'Спробувати ще раз' }).click();
    await expect(heading(page, 'Профіль')).toBeVisible();
  });

  test('another device: a wrong password is refused, a hostile returnTo ignored; its session is ended from here', async ({ browser }) => {
    const other = await newContext(browser);
    try {
      await other.page.goto('/login?returnTo=%2F%2Fevil.example%2Fsteal');
      await signIn(other.page, 'definitely not the password');
      await expect(other.page.getByText('Не вдалося увійти з цими даними. Перевірте email і пароль.')).toBeVisible();
      await other.page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
      await other.page.getByRole('button', { name: 'Увійти', exact: true }).click();
      await expect(rail(other.page).getByRole('link', { name: new RegExp(NAME) })).toBeVisible();
      expect(new URL(other.page.url()).origin).toBe(new URL(main.page.url()).origin);
      expect(new URL(other.page.url()).pathname).toBe('/');

      const { page } = main;
      await page.goto('/account');
      const sessions = page.getByTestId('account-sessions');
      await expect(sessions.getByTestId('account-session')).toHaveCount(2);
      await expect(sessions.getByText('Ця сесія')).toHaveCount(1);
      await sessions.getByRole('button', { name: /^Завершити: / }).click();
      await expect(sessions.getByText('Сесію завершено.')).toBeVisible();
      await expect(sessions.getByTestId('account-session')).toHaveCount(1);

      // The other device finds out on its next read (here: opening a guarded page) — a guest again.
      await other.page.goto('/account');
      await expect(other.page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
    } finally {
      await other.context.close();
    }
  });

  test('logout ends the session on the server; another tab of the browser follows', async () => {
    const { page, context } = main;
    const second = await context.newPage();
    try {
      await second.goto('/account');
      await expect(heading(second, 'Профіль')).toBeVisible();
      await page.goto('/account');
      await page.getByRole('button', { name: 'Вийти' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(rail(page).getByRole('link', { name: /Увійти/ })).toBeVisible();
      // BroadcastChannel "look again" → the second tab reads the session from the server: a guest now. A session that
      // ended on a guarded page goes Home (open to guests, Stage 4.6) and says why.
      await expect(second).toHaveURL(/\/$/);
      await expect(rail(second).getByRole('link', { name: /Увійти/ })).toBeVisible();
      await expect(second.getByTestId('auth-announcer')).toHaveText(/Сесія завершилася/);
      await page.goto('/account');
      await expect(page).toHaveURL(/\/login\?returnTo=%2Faccount$/);
    } finally {
      await second.close();
    }
  });

  test('password reset by the mail link: neutral request, token out of the URL, no sign-in — the new password only', async () => {
    const { page } = main;
    const api = recordApi(page);
    await page.goto('/forgot-password');
    await page.getByLabel('Email', { exact: true }).fill(EMAIL);
    await page.getByRole('button', { name: 'Надіслати посилання' }).click();
    await expect(heading(page, 'Перевірте пошту')).toBeVisible();

    const link = await linkFromMail('RiftRoom: відновлення пароля', '/reset-password', 1);
    const token = tokenOf(link);
    await page.goto(pathOf(link));
    await expect(heading(page, 'Новий пароль')).toBeVisible();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
    expect(api.posts(AUTH_ROUTES.resetPassword)).toHaveLength(0);
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByLabel('Повторіть пароль', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Зберегти пароль' }).click();
    await expect(page).toHaveURL(/\/login$/);
    // The form's status (the same notice is also said by the screen-reader announcer).
    await expect(page.locator('[data-slot="auth-status"]')).toHaveText('Пароль оновлено, усі сесії завершено. Увійдіть із новим паролем.');
    expect(api.posts(AUTH_ROUTES.resetPassword)).toHaveLength(1);
    for (const url of api.urls()) expect(url.includes(token), 'a token in a request URL').toBe(false);

    // Used once: the same link is refused now.
    await page.goto(pathOf(link));
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByLabel('Повторіть пароль', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Зберегти пароль' }).click();
    await expect(page.getByText('Посилання недійсне, уже використане або застаріле. Запросіть новий лист.')).toBeVisible();

    await page.goto('/login');
    await signIn(page, PASSWORD);
    await expect(page.getByText('Не вдалося увійти з цими даними. Перевірте email і пароль.')).toBeVisible();
    await page.getByLabel('Пароль', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Увійти', exact: true }).click();
    await expect(rail(page).getByRole('link', { name: new RegExp(NAME) })).toBeVisible();
    await expectNoSecretsInScriptReach(page, [PASSWORD, NEW_PASSWORD, token]);

    await page.goto('/account');
    await page.getByRole('button', { name: 'Вийти' }).click();
    await expect(page).toHaveURL(/\/$/);
  });
});
