import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createDemoAdapters } from './composition/adapters.demo';
import { createApp } from './composition/create-app';

/*
 * Home — the social Feed (D-15 app shell): the main area shows it on `/`; Now Playing stays in the
 * context panel. URL, Stage and Dock keep their rules: a module page replaces Home, closing it brings
 * Home back with its state. Demo data; nothing is sent.
 */

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });
const feed = () => within(stage()).getByRole('feed', { name: 'Стрічка' });
const posts = () => within(feed()).getAllByRole('article');

async function renderApp(path = '/') {
  const app = createApp({ apiBaseUrl: '' }, { adapters: createDemoAdapters(), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } });
  const view = render(<AppRoot app={app} />);
  await screen.findByRole('navigation', { name: 'Основна навігація' });
  return { app, view, path: () => app.router.state.location.pathname };
}

describe('Home — the social Feed', () => {
  it('/ shows a page header and the Feed: text, track, image and recommendation posts, newest first', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    expect(within(stage()).getByRole('heading', { level: 2, name: 'Головна' })).toBeTruthy();
    expect(await within(stage()).findByRole('feed', { name: 'Стрічка' })).toBeTruthy();
    expect(posts()).toHaveLength(5);
    expect(within(feed()).getByText('Midnight Echo')).toBeTruthy();
    expect(within(feed()).getByRole('img', { name: /Монохромна абстрактна ілюстрація/ })).toBeTruthy();
    expect(within(feed()).getByText('Рекомендація')).toBeTruthy();
    const times = posts().map((post) => Date.parse(post.querySelector('time')?.getAttribute('dateTime') ?? ''));
    expect(times).toEqual(times.toSorted((a, b) => b - a));
    expect(within(posts()[0] as HTMLElement).getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toBeTruthy();
  });

  it('honest actions: like works locally; comments and share are marked as not available yet', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/');
    await within(stage()).findByRole('feed', { name: 'Стрічка' });
    const first = posts()[0] as HTMLElement;
    await user.click(within(first).getByRole('button', { name: 'Подобається: 12' }));
    expect(within(first).getByRole('button', { name: 'Подобається: 13' }).getAttribute('aria-pressed')).toBe('true');
    expect(Object.keys(app.dependencies.social.feed.store.getState().liked)).toEqual(['p1']);
    for (const name of [/^Коментарі: 3 — незабаром$/, /^Поділитися — незабаром$/]) {
      expect((within(first).getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('a module page replaces Home; closing it brings Home back with its likes', async () => {
    const user = userEvent.setup();
    const { app, path } = await renderApp('/');
    await within(stage()).findByRole('feed', { name: 'Стрічка' });
    await user.click(within(posts()[0] as HTMLElement).getByRole('button', { name: /^Подобається/ }));

    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitFor(() => expect(path()).toBe('/chat'));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(within(stage()).queryByRole('feed')).toBeNull();

    await user.click(within(stage()).getByRole('button', { name: 'Закрити чат' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitForWorkspace({ dock: ['Музика'] });
    expect(within(posts()[0] as HTMLElement).getByRole('button', { name: /^Подобається/ }).getAttribute('aria-pressed')).toBe('true');
    // Focus lands on the page that is open again (the Chat has no place in the context panel).
    await waitFor(() => expect(document.activeElement).toBe(within(stage()).getByRole('heading', { level: 2, name: 'Головна' })));
    await act(() => app.router.navigate(-1));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
  });
});
