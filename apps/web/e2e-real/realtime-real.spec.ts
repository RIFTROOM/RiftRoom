import { expect, test, type APIRequestContext, type BrowserContext, type Page, type WebSocket } from '@playwright/test';
import { AUTH_ROUTES, REALTIME_PATH } from '@riftroom/contracts';
import { io } from 'socket.io-client';

// Stage 7 — realtime with the real API, end to end: Web (vite dev, local-API opt-in) → same-origin /ws through the
// Vite proxy → API (Socket.IO, websocket only) → Redis / PostgreSQL. One synthetic account of this run (created through
// the API and verified by its Mailpit link); nothing is mocked. No password, token, cookie value or address is printed.

const MAILPIT = process.env.RIFTROOM_E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025';
const API = `http://127.0.0.1:${process.env.RIFTROOM_API_PORT ?? '3000'}`;
const WEB_PORT = process.env.RIFTROOM_E2E_WEB_PORT ?? '5174';
const WEB = `http://localhost:${WEB_PORT}`;
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.toLowerCase();
const EMAIL = `rt-${RUN}@riftroom.test`;
const PASSWORD = `rift realtime ${RUN} пароль`;
const SESSION_COOKIE = 'rr_session';

const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
const dock = (page: Page) => page.getByRole('complementary', { name: 'Віджети' });

/**
 * Every realtime WebSocket the page opens (Socket.IO at /ws), with what it carried. A full page load starts a new
 * document (Playwright does not report the old document's socket as closed then): `open` counts the sockets of the
 * current document only.
 */
function recordSockets(page: Page) {
  const sockets: { socket: WebSocket; document: number; sent: string[]; received: string[] }[] = [];
  let document = 0;
  // A new document = a navigation request of the main frame (client-side navigation makes none).
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) document += 1;
  });
  page.on('websocket', (socket) => {
    if (new URL(socket.url()).pathname.replace(/\/$/, '') !== REALTIME_PATH) return;
    const entry = { socket, document, sent: [] as string[], received: [] as string[] };
    socket.on('framesent', ({ payload }) => void entry.sent.push(String(payload)));
    socket.on('framereceived', ({ payload }) => void entry.received.push(String(payload)));
    sockets.push(entry);
  });
  return {
    all: () => sockets,
    open: () => sockets.filter((entry) => entry.document === document && !entry.socket.isClosed()),
    last: () => sockets.at(-1),
  };
}

/**
 * The page's realtime sockets go through Playwright to the REAL API (connectToServer: every frame is passed on
 * unchanged); the test can cut one — both ends close, as a lost network looks to the browser and to the API.
 * (Chromium's offline emulation does not close an open WebSocket, so it cannot be used for this.)
 */
async function cuttableSockets(page: Page) {
  const links: { received: string[]; closed: boolean; cut: () => void }[] = [];
  await page.routeWebSocket(new RegExp(`${REALTIME_PATH}/`), (ws) => {
    const server = ws.connectToServer();
    const link = {
      received: [] as string[],
      closed: false,
      cut: () => {
        link.closed = true;
        void server.close({ code: 1001, reason: 'cut' });
        void ws.close({ code: 1001, reason: 'cut' });
      },
    };
    server.onMessage((message) => {
      link.received.push(String(message));
      ws.send(message);
    });
    ws.onMessage((message) => server.send(message));
    ws.onClose(() => void (link.closed = true));
    server.onClose(() => void (link.closed = true));
    links.push(link);
  });
  return links;
}

async function verifiedAccount(request: APIRequestContext): Promise<void> {
  const register = await request.post(`${API}${AUTH_ROUTES.register}`, {
    data: { email: EMAIL, handle: `rt_${RUN}`, displayName: 'Синтетичний Реалтайм', password: PASSWORD },
    headers: { Origin: WEB },
  });
  expect(register.status(), 'register').toBe(202);
  let token: string | undefined;
  await expect
    .poll(
      async () => {
        const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=500`)).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
        const mail = list.messages.find((message) => message.To.some((to) => to.Address === EMAIL));
        if (!mail) return false;
        const body = (await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}`)).json()) as { Text: string };
        token = /verify-email#token=([A-Za-z0-9_-]+)/.exec(body.Text)?.[1];
        return token !== undefined;
      },
      { message: 'the verification mail in Mailpit', timeout: 30_000 },
    )
    .toBe(true);
  const verify = await request.post(`${API}${AUTH_ROUTES.verifyEmail}`, { data: { token }, headers: { Origin: WEB } });
  expect(verify.status(), 'verify').toBe(200);
}

async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByLabel('Пароль', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Увійти', exact: true }).click();
  await expect(rail(page).getByRole('link', { name: /Синтетичний Реалтайм/ })).toBeVisible();
}

async function sessionCookie(context: BrowserContext): Promise<string> {
  const cookie = (await context.cookies()).find(({ name }) => name === SESSION_COOKIE);
  expect(cookie, 'the session cookie').toBeDefined();
  return `${cookie!.name}=${cookie!.value}`;
}

/** A Socket.IO handshake straight to the API with this Origin: 'connected' or the refusal ('refused:<code|none>'). */
function handshake(origin: string, cookie: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = io(API, { path: REALTIME_PATH, transports: ['websocket'], reconnection: false, timeout: 5_000, extraHeaders: { origin, cookie } });
    socket.on('connect', () => {
      socket.close();
      resolve('connected');
    });
    socket.on('connect_error', (error: Error & { data?: { code?: string } }) => {
      socket.close();
      resolve(`refused:${error.data?.code ?? 'none'}`);
    });
  });
}

test.describe.configure({ mode: 'serial' });

test.describe('Realtime with the real API (Stage 7)', () => {
  test.beforeAll(async ({ playwright }) => {
    const request = await playwright.request.newContext();
    await verifiedAccount(request);
    await request.dispose();
  });

  test('one socket per tab: signing in opens it; navigation and moving widgets never open a second one', async ({ page }) => {
    const sockets = recordSockets(page);
    await page.goto('/login');
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    expect(sockets.all(), 'a guest opens no realtime socket').toHaveLength(0);

    await signIn(page);
    await expect.poll(() => sockets.open().length, { message: 'the realtime socket after sign-in' }).toBe(1);
    // The clock was synced over it: time.ping went out and was answered.
    await expect.poll(() => sockets.last()!.sent.some((frame) => frame.includes('"time.ping"'))).toBe(true);
    await expect.poll(() => sockets.last()!.received.some((frame) => frame.includes('"serverTime"'))).toBe(true);

    expect(sockets.all(), 'sign-in and the SPA navigation after it reuse one socket').toHaveLength(1);
    await page.goto('/');
    // A full page load is a new document: its old socket closes, the new page opens exactly one.
    await expect.poll(() => [sockets.all().length, sockets.open().length]).toEqual([2, 1]);
    const before = sockets.all().length;

    for (const name of ['Чат', 'Музика', 'Головна', 'Чат', 'Музика']) {
      await rail(page).getByRole('link', { name, exact: true }).click();
      await expect(stage(page)).toBeVisible();
    }
    await rail(page).getByRole('link', { name: 'Головна', exact: true }).click();
    // Moving the Music widget from the dock to the Stage and back (Workspace docking).
    for (let round = 0; round < 2; round += 1) {
      await dock(page).getByRole('button', { name: 'Відкрити музику' }).click();
      await expect(page).toHaveURL(/\/music$/);
      await stage(page).getByRole('button', { name: 'Згорнути музику' }).click();
      await expect(page).toHaveURL(/\/$/);
    }
    await rail(page).getByRole('link', { name: 'Чат', exact: true }).click();
    await page.goBack();
    await page.goForward();

    expect(sockets.all().length, 'no new socket by client-side navigation or widget moves').toBe(before);
    expect(sockets.open()).toHaveLength(1);
  });

  test('a foreign Origin is refused before the upgrade; the allowed one with the same cookie connects', async ({ page, context }) => {
    await signIn(page);
    const cookie = await sessionCookie(context);
    expect(await handshake(WEB, cookie)).toBe('connected');
    expect(await handshake('http://evil.example', cookie)).toBe('refused:none');
    expect(await handshake(`http://127.0.0.1:${WEB_PORT}`, cookie)).toBe('refused:none');
    expect(await handshake(WEB, `${SESSION_COOKIE}=forged`)).toBe('refused:UNAUTHENTICATED');
  });

  test('a session ended from another device closes its socket at once; the tab becomes a guest and does not reconnect', async ({ browser, page }) => {
    const other = await browser.newContext();
    try {
      const otherPage = await other.newPage();
      const otherSockets = recordSockets(otherPage);
      await signIn(otherPage);
      await otherPage.goto('/account');
      await expect.poll(() => otherSockets.open().length).toBe(1);

      await signIn(page);
      await page.goto('/account');
      // Every other session of this account ends (the other device among them); this one stays.
      const sessions = page.getByTestId('account-sessions');
      await sessions.getByRole('button', { name: 'Завершити всі інші' }).click();
      await expect(sessions.getByTestId('account-session')).toHaveCount(1);

      await expect.poll(() => otherSockets.open().length, { message: 'the ended session’s socket is closed', timeout: 10_000 }).toBe(0);
      // Pushed by the server, not found on the next read: the guarded page goes Home (open to guests) and says why.
      await expect(otherPage).toHaveURL(/\/$/, { timeout: 15_000 });
      await expect(rail(otherPage).getByRole('link', { name: /Увійти/ })).toBeVisible();
      await expect(otherPage.getByTestId('auth-announcer')).toHaveText(/Сесія завершилася/);
      const count = otherSockets.all().length;
      await otherPage.waitForTimeout(2_000);
      expect(otherSockets.all().length, 'no reconnect after the session ended').toBe(count);
    } finally {
      await other.close();
    }
  });

  test('a dropped connection comes back by itself (backoff), with the clock synced again', async ({ page }) => {
    const links = await cuttableSockets(page);
    await signIn(page);
    await expect.poll(() => links.length, { message: 'the realtime socket' }).toBe(1);
    await expect.poll(() => links[0]!.received.some((frame) => frame.includes('"serverTime"'))).toBe(true);

    // The connection is lost (both ends closed, as a network drop looks to each side); the page does nothing.
    links[0]!.cut();
    await expect.poll(() => links.length, { message: 'reconnected', timeout: 40_000 }).toBe(2);
    await expect.poll(() => links[1]!.received.some((frame) => frame.includes('"serverTime"')), { message: 'clock resynced' }).toBe(true);
    await expect(rail(page).getByRole('link', { name: /Синтетичний Реалтайм/ })).toBeVisible();
  });

  test('the session is checked again on reconnect: ended while disconnected → refused → the tab becomes a guest', async ({ page, context, playwright }) => {
    const links = await cuttableSockets(page);
    await signIn(page);
    await page.goto('/account');
    await expect.poll(() => links.filter(({ closed }) => !closed).length).toBe(1);
    // Everything the page loads is here: a request still on its way would get 401 after the sign-out below, and the tab
    // would be a guest before it ever tried to reconnect.
    await page.waitForLoadState('networkidle');
    const cookie = await sessionCookie(context);

    const live = links.find(({ closed }) => !closed)!;
    const count = links.length;
    live.cut();
    // While the tab is disconnected, its session ends on the server (sign-out with its cookie, from elsewhere).
    const request = await playwright.request.newContext();
    expect((await request.post(`${API}${AUTH_ROUTES.logout}`, { data: {}, headers: { cookie, Origin: WEB } })).status()).toBe(204);
    await request.dispose();

    await expect(page).toHaveURL(/\/$/, { timeout: 40_000 });
    await expect(rail(page).getByRole('link', { name: /Увійти/ })).toBeVisible();
    await expect(page.getByTestId('auth-announcer')).toHaveText(/Сесія завершилася/);
    // It tried once more and was refused (UNAUTHENTICATED) — no reconnect loop.
    const after = links.length;
    expect(after).toBeGreaterThan(count);
    await page.waitForTimeout(3_000);
    expect(links.length).toBe(after);
  });

  test('logout from the page closes its socket', async ({ page }) => {
    const sockets = recordSockets(page);
    await signIn(page);
    await page.goto('/account');
    await expect.poll(() => sockets.open().length).toBe(1);
    await page.getByRole('button', { name: 'Вийти' }).click();
    await expect.poll(() => sockets.open().length, { message: 'logout closes the socket' }).toBe(0);
    await page.waitForTimeout(2_000);
    expect(sockets.open()).toHaveLength(0);
  });
});
