import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AppRoot } from './AppRoot';
import { createApp } from './composition/create-app';
import { createSurfacePathValidator, workspaceRoutePatterns } from '../modules/workspace';
import { createAppRoutes } from './router/routes';
import { dockableDefinitions, dockableRouteCopy } from './workspace/dockables';
import { createTestAdapters } from '../test/demo/adapters';

const routesConfig = {
  patterns: workspaceRoutePatterns(dockableDefinitions),
  isSurfacePath: createSurfacePathValidator(dockableDefinitions),
  copy: dockableRouteCopy,
};

function renderApp(initialEntries: string[] = ['/']) {
  const app = createApp({ apiBaseUrl: '' }, { adapters: createTestAdapters({ authLatencyMs: 0 }), history: { kind: 'memory', initialEntries } });
  const view = render(<AppRoot app={app} />);
  return { app, ...view };
}

describe('routes', () => {
  it('each router gets its own route tree (React Router patches lazy routes in place)', () => {
    expect(createAppRoutes(routesConfig)).not.toBe(createAppRoutes(routesConfig));
    expect(createAppRoutes(routesConfig)[0]?.children?.[0]).not.toBe(createAppRoutes(routesConfig)[0]?.children?.[0]);
  });

  it('every screen is a lazy route (no screen code in the initial chunk)', () => {
    const children = createAppRoutes(routesConfig)[0]?.children ?? [];
    expect(children.map((route) => route.path ?? route.id)).toEqual(['workspace', 'login', 'register', 'verify', 'verify-email', 'forgot-password', 'reset-password', 'account', '*']);
    // Workspace surfaces: one lazy layout route, its children only carry the URL.
    expect(children[0]?.children?.map((route) => route.path ?? '(index)')).toEqual(['(index)', 'chat', 'chat/:conversationId', 'music', 'music/:view']);
    for (const route of children) {
      expect(route.lazy).toBeDefined();
      expect(route.Component).toBeUndefined();
      expect(route.element).toBeUndefined();
    }
  });
});

describe('Workspace at /', () => {
  it('opens the app shell (D-18): one top bar, one sidebar, Home with the Feed, friends in the context panel, the player; no canvas', async () => {
    renderApp(['/']);
    const stage = await screen.findByRole('main', { name: 'Головна область' });
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('navigation', { name: 'Основна навігація' })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'RIFTROOM' })).toBeTruthy();
    expect(stage.dataset.mode).toBe('home');
    expect(await within(stage).findByRole('heading', { level: 2, name: 'Головна' })).toBeTruthy();
    expect(document.querySelector('canvas')).toBeNull();
    // The Chat is a section of its own: neither the context panel nor the player says anything about it.
    const dock = screen.getByRole('complementary', { name: 'Віджети' });
    expect(await within(dock).findByRole('heading', { name: 'Друзі зараз' })).toBeTruthy();
    expect(within(dock).getAllByRole('heading')).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Плеєр' })).toBeTruthy();
    // The one backdrop is behind the pages, not in them.
    const backdrop = document.querySelector('[data-slot="app-backdrop"]')!;
    expect(document.querySelectorAll('[data-slot="app-backdrop"]')).toHaveLength(1);
    expect(backdrop.contains(stage) || stage.contains(backdrop)).toBe(false);
    expect(screen.getByText('Демо-дані')).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Робочий простір · RIFTROOM'));
  });

  it('marks the current page in the rail and names every control', async () => {
    renderApp(['/']);
    const nav = await screen.findByRole('navigation', { name: 'Основна навігація' });
    const home = within(nav).getByRole('link', { name: 'Головна' });
    expect(home.getAttribute('aria-current')).toBe('page');
    expect(home.getAttribute('href')).toBe('/');
    for (const button of screen.getAllByRole('button')) {
      expect(button.getAttribute('aria-label') ?? button.textContent?.trim()).toBeTruthy();
    }
  });
});

describe('navigation', () => {
  it('deep links straight into /login and /register (refresh lands on the same screen)', async () => {
    renderApp(['/register']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Створення облікового запису' })).toBeTruthy();
    expect(screen.getByLabelText('Пароль')).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Створення облікового запису · RIFTROOM'));
  });

  it('client navigation focuses the new screen (an Auth form: its first field) and announces it; Back / Forward work', async () => {
    const user = userEvent.setup();
    const { app } = renderApp(['/']);
    // The profile in the sidebar leads to sign-in while there is no session.
    await user.click(await within(await screen.findByRole('navigation', { name: 'Основна навігація' })).findByRole('link', { name: /Увійти/ }));
    // Wait for the lazy screen itself; the previous <main> stays on screen until it has loaded.
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Email')));
    expect(screen.getByTestId('route-announcer').textContent).toBe('Сторінка: Вхід');

    await user.click(screen.getByRole('link', { name: 'Створити обліковий запис' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Створення облікового запису' })).toBeTruthy();

    await act(() => app.router.navigate(-1));
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    await act(() => app.router.navigate(-1));
    expect(await screen.findByRole('main', { name: 'Головна область' })).toBeTruthy();
    await act(() => app.router.navigate(1));
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
  });

  it('a sign-in the demo cannot match stays on /login with a form error and signs nobody in', async () => {
    const user = userEvent.setup();
    const { app } = renderApp(['/login']);
    await user.type(await screen.findByLabelText('Email'), 'nobody@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'not-a-real-password');
    await user.click(screen.getByRole('button', { name: 'Увійти' }));
    expect(await screen.findByText(/Не вдалося увійти з цими даними/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/Не вдалося увійти з цими даними/);
    expect(app.router.state.location.pathname).toBe('/login');
    expect(app.dependencies.auth.store.getState().status).toBe('guest');
  });

  it('unknown addresses show Not Found with a way home', async () => {
    const user = userEvent.setup();
    renderApp(['/no/such/page']);
    expect(await screen.findByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeTruthy();
    expect(screen.getByText('/no/such/page')).toBeTruthy();
    await waitFor(() => expect(document.title).toBe('Сторінку не знайдено · RIFTROOM'));
    await user.click(screen.getByRole('link', { name: 'До робочого простору' }));
    expect(await screen.findByRole('main', { name: 'Головна область' })).toBeTruthy();
  });
});
