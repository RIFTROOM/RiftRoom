import { AUTH_ROUTES } from '@riftroom/contracts';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createFakeRealtimeSocket } from '../platform/realtime/fake-realtime-socket';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { AppRoot } from './AppRoot';
import { createLocalApiAdapters } from './composition/adapters.local-api';
import { createApp } from './composition/create-app';

/*
 * The account mode of the web app (Stage 6.7) through the real composition, router and HTTP adapter — the API is a
 * fake `fetch` here (the real Web → API → PostgreSQL/Redis/Mailpit scenario is the e2e-real Playwright suite). The
 * state of the session comes from GET /api/auth/session only; 503 is "unavailable", never a guest.
 */

const USER = { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена Коваль' };
const TOKEN = 'Tk_'.padEnd(43, 'x');
const OTHER_ID = '0b7e7d5e-1c2d-4e3f-8a9b-0c1d2e3f4a5b';
const CURRENT_ID = '1c8f8e6f-2d3e-4f40-9bac-1d2e3f4a5b6c';

type State = 'anonymous' | 'verification_required' | 'authenticated' | 'down';

const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (status: number, code: string) => json(status, { error: { code, message: 'x' } });

const summary = (id: string, current: boolean) => ({
  id,
  current,
  createdAt: '2026-12-01T10:00:00.000Z',
  lastSeenAt: '2026-12-05T10:00:00.000Z',
  device: current ? { kind: 'desktop', os: 'macOS', browser: 'Firefox' } : { kind: 'mobile', os: 'Android', browser: 'Chrome' },
});

/** A tiny fake API: the test sets the state of "the cookie"; every request is recorded. */
function fakeServer(initial: State) {
  const server = {
    state: initial,
    logoutAnswers: [] as number[],
    sessionsAnswer: 200,
    others: [OTHER_ID],
    requests: [] as Array<{ method: string; path: string; body: unknown }>,
  };
  const fetch = async (path: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET';
    const body: unknown = init.body ? JSON.parse(String(init.body)) : undefined;
    server.requests.push({ method, path, body });
    const route = `${method} ${path}`;
    if (route === `GET ${AUTH_ROUTES.session}`) {
      if (server.state === 'down') return apiError(503, 'SERVICE_UNAVAILABLE');
      return json(200, server.state === 'authenticated' ? { status: 'authenticated', user: USER } : { status: server.state });
    }
    if (route === `POST ${AUTH_ROUTES.logout}`) {
      const status = server.logoutAnswers.shift() ?? 204;
      if (status !== 204) return apiError(status, 'SERVICE_UNAVAILABLE');
      server.state = 'anonymous';
      return json(204);
    }
    if (route === `POST ${AUTH_ROUTES.verifyEmail}`) {
      if (server.state === 'verification_required') server.state = 'authenticated';
      return json(200, { status: 'verified' });
    }
    if (route === `POST ${AUTH_ROUTES.resendVerification}`) return json(202, { status: 'accepted' });
    if (route === `GET ${AUTH_ROUTES.sessions}`) {
      if (server.sessionsAnswer === 401) return apiError(401, 'UNAUTHENTICATED');
      return json(200, { sessions: [summary(CURRENT_ID, true), ...server.others.map((id) => summary(id, false))], truncated: false });
    }
    if (route === `POST ${AUTH_ROUTES.revokeSession}`) {
      const { sessionId } = body as { sessionId: string };
      server.others = server.others.filter((id) => id !== sessionId);
      return json(204);
    }
    throw new Error(`unexpected ${route}`);
  };
  return { server, fetch };
}

function renderAccountApp(path: string, initial: State, mailpitUrl?: string) {
  const { server, fetch } = fakeServer(initial);
  const app = createApp({ apiBaseUrl: '' }, { adapters: createLocalApiAdapters({ fetch, realtimeSocket: createFakeRealtimeSocket, mailpitUrl }), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } });
  render(<AppRoot app={app} />);
  const location = () => app.router.state.location;
  return { app, server, location };
}

const writes = (server: { requests: Array<{ method: string; path: string; body: unknown }> }) => server.requests.filter((request) => request.method === 'POST');

describe('account mode (Stage 6.7)', () => {
  it('the API cannot be reached: the guarded page says so and offers a retry — it does not sign anyone out', async () => {
    const user = userEvent.setup();
    const { server, location } = renderAccountApp('/account', 'down');
    expect(await screen.findByRole('heading', { level: 1, name: 'Сервер недоступний' })).toBeTruthy();
    expect(location().pathname).toBe('/account');
    expect(screen.queryByRole('heading', { name: 'Вхід' })).toBeNull();
    server.state = 'authenticated';
    await user.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Профіль' })).toBeTruthy();
    expect(screen.getByText('@olena')).toBeTruthy();
  });

  it('a guest is sent to sign in, with a safe returnTo', async () => {
    const { location } = renderAccountApp('/account', 'anonymous');
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    expect(`${location().pathname}${location().search}`).toBe('/login?returnTo=%2Faccount');
    // No demo sign-in in the account mode.
    expect(screen.queryByRole('button', { name: 'Увійти в деморежим' })).toBeNull();
  });

  it('unverified: only resend and sign-out — the guarded page and the sign-in page lead to /verify', async () => {
    const user = userEvent.setup();
    const { server, location } = renderAccountApp('/account', 'verification_required');
    expect(await screen.findByRole('heading', { level: 1, name: 'Підтвердження email' })).toBeTruthy();
    expect(location().pathname).toBe('/verify');
    expect(screen.getByRole('button', { name: 'Надіслати лист' })).toBeTruthy();
    await user.type(screen.getByLabelText('Email'), 'olena@example.com');
    await user.click(screen.getByRole('button', { name: 'Надіслати лист' }));
    expect(await screen.findByText(/Якщо адреса olena@example.com може отримати лист підтвердження/)).toBeTruthy();
    expect(writes(server).map((request) => request.path)).toEqual([AUTH_ROUTES.resendVerification]);

    await user.click(screen.getByRole('button', { name: 'Вийти' }));
    // Signed out: a guest may still ask for the mail here, but there is no session to sign out of.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Вийти' })).toBeNull());
    expect(screen.getByText('Щоб завершити реєстрацію, відкрийте посилання з листа на цьому пристрої.')).toBeTruthy();
    expect(server.state).toBe('anonymous');
  });

  it('waiting for the letter: with a local mail catcher the page says where the letters are, otherwise there is no such link', async () => {
    const first = renderAccountApp('/verify', 'verification_required', 'http://127.0.0.1:8025/view/latest?token=x');
    const link = await screen.findByRole('link', { name: 'Відкрити локальну пошту (нова вкладка)' });
    expect(link.getAttribute('href')).toBe('http://127.0.0.1:8025');
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    first.app.dispose();
    cleanup();
    for (const address of [undefined, 'https://mail.example.com']) {
      const { app } = renderAccountApp('/verify', 'verification_required', address);
      expect(await screen.findByRole('button', { name: 'Надіслати лист' })).toBeTruthy();
      expect(screen.queryByText(/Локальний режим/)).toBeNull();
      expect(screen.queryByRole('link', { name: /локальну пошту/ })).toBeNull();
      app.dispose();
      cleanup();
    }
  });

  it('the verification link: the token leaves the address bar at once, nothing is sent until "Підтвердити", then the cookie decides', async () => {
    const user = userEvent.setup();
    const { server, location } = renderAccountApp(`/verify-email#token=${TOKEN}`, 'verification_required');
    expect(await screen.findByRole('heading', { level: 1, name: 'Підтвердження email' })).toBeTruthy();
    await waitFor(() => expect(location().hash).toBe(''));
    expect(location().pathname).toBe('/verify-email');
    expect(writes(server)).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Підтвердити' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Email підтверджено' })).toBeTruthy();
    expect(screen.getByText('Адресу підтверджено. Ви вже ввійшли в цьому браузері.')).toBeTruthy();
    expect(writes(server)).toEqual([{ method: 'POST', path: AUTH_ROUTES.verifyEmail, body: { token: TOKEN } }]);
    // Re-read after verify: the last Auth request is the session state (then the Music library loads for the account).
    expect(server.requests.findLast(({ path }) => path.startsWith('/api/auth/'))).toMatchObject({ method: 'GET', path: AUTH_ROUTES.session });
    for (const request of server.requests) expect(request.path).not.toContain(TOKEN);
  });

  it('another link opened in the same tab replaces the token and starts afresh (same-document fragment change)', async () => {
    const user = userEvent.setup();
    const { app, server, location } = renderAccountApp(`/verify-email#token=${TOKEN}`, 'verification_required');
    await user.click(await screen.findByRole('button', { name: 'Підтвердити' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Email підтверджено' })).toBeTruthy();
    const second = 'Second_'.padEnd(43, 'y');
    await app.router.navigate(`/verify-email#token=${second}`);
    await user.click(await screen.findByRole('button', { name: 'Підтвердити' }));
    await waitFor(() => expect(writes(server).map((request) => request.body)).toEqual([{ token: TOKEN }, { token: second }]));
    expect(location().hash).toBe('');
    await app.router.navigate('/verify-email#token=bad');
    expect(await screen.findByRole('heading', { level: 1, name: 'Посилання неповне' })).toBeTruthy();
  });

  it('a link without a token says so (and sends nothing)', async () => {
    const { server } = renderAccountApp('/verify-email#token=bad', 'anonymous');
    expect(await screen.findByRole('heading', { level: 1, name: 'Посилання неповне' })).toBeTruthy();
    expect(writes(server)).toEqual([]);
  });

  it('sessions: listed with "Ця сесія"; another is ended only after the server confirms; logout 503 is not a sign-out', async () => {
    const user = userEvent.setup();
    const { server, location } = renderAccountApp('/account', 'authenticated');
    const section = await screen.findByTestId('account-sessions');
    await waitFor(() => expect(within(section).getAllByTestId('account-session')).toHaveLength(2));
    expect(within(section).getByText('Ця сесія')).toBeTruthy();
    await user.click(within(section).getByRole('button', { name: /^Завершити: / }));
    expect(await within(section).findByText('Сесію завершено.')).toBeTruthy();
    await waitFor(() => expect(within(section).getAllByTestId('account-session')).toHaveLength(1));
    expect(writes(server)).toEqual([{ method: 'POST', path: AUTH_ROUTES.revokeSession, body: { sessionId: OTHER_ID } }]);

    server.logoutAnswers.push(503);
    await user.click(screen.getByRole('button', { name: 'Вийти' }));
    expect(await screen.findByText('Не вдалося вийти: сервер не відповів. Сесія ще активна — спробуйте ще раз.')).toBeTruthy();
    expect(location().pathname).toBe('/account');
    await user.click(screen.getByRole('button', { name: 'Вийти' }));
    await waitFor(() => expect(location().pathname).toBe('/'));
    expect(server.state).toBe('anonymous');
  });

  it('a session ended elsewhere (401 on the list) ends here too, with a notice', async () => {
    const { server, app } = renderAccountApp('/account', 'authenticated');
    server.sessionsAnswer = 401;
    server.state = 'anonymous';
    await waitFor(() => expect(app.dependencies.auth.store.getState()).toMatchObject({ status: 'guest', notice: 'session-ended' }));
  });

  it('registration asks for the handle in the account mode', async () => {
    renderAccountApp('/register', 'anonymous');
    expect(await screen.findByRole('heading', { level: 1, name: 'Створення облікового запису' })).toBeTruthy();
    expect(screen.getByLabelText(/Ім’я користувача/)).toBeTruthy();
  });
});
