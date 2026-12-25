import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { MusicModuleApi } from '../modules/music';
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
  it('/ shows a page header, the composer and the Feed: text, track, image, recommendation and room posts, newest first', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    expect(within(stage()).getByRole('heading', { level: 2, name: 'Головна' })).toBeTruthy();
    expect(within(stage()).getByRole('region', { name: 'Нова публікація' })).toBeTruthy();
    expect(await within(stage()).findByRole('feed', { name: 'Стрічка' })).toBeTruthy();
    expect(posts()).toHaveLength(6);
    const room = posts().find((post) => within(post).queryByText('Нічна кімната')) as HTMLElement;
    expect(within(room).getByText(/Веде Ірина/).textContent).toContain('6 учасників');
    expect((within(room).getByRole('button', { name: /Переглянути кімнату/ }) as HTMLButtonElement).disabled).toBe(true);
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

  it('the post menu: hide → "undo" gets focus; undo → focus back on the menu; "soon" items are disabled', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/');
    await within(stage()).findByRole('feed', { name: 'Стрічка' });
    const trigger = within(posts()[0] as HTMLElement).getByRole('button', { name: 'Дії з постом: Марія Шевчук' });
    await user.click(trigger);
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Поскаржитися незабаром' }).getAttribute('aria-disabled')).toBe('true');
    expect(within(menu).queryByRole('menuitem', { name: 'Видалити пост' })).toBeNull();
    await user.click(within(menu).getByRole('menuitem', { name: 'Сховати пост' }));
    const undo = within(posts()[0] as HTMLElement).getByRole('button', { name: 'Повернути' });
    await waitFor(() => expect(document.activeElement).toBe(undo));
    expect(app.dependencies.social.feed.store.getState().hidden).toEqual({ p1: true });
    await user.click(undo);
    await waitFor(() => expect(document.activeElement).toBe(within(posts()[0] as HTMLElement).getByRole('button', { name: 'Дії з постом: Марія Шевчук' })));
  });

  it('composer: empty is refused with a tied error; a text post appears on top, marked local; nothing is sent', async () => {
    const user = userEvent.setup();
    const adapters = createDemoAdapters();
    const app = createApp({ apiBaseUrl: '' }, { adapters, history: { kind: 'memory', initialEntries: ['/'] }, overrides: { storage: createMemoryStorage() } });
    render(<AppRoot app={app} />);
    await waitForWorkspace({ dock: ['Музика'] });
    await within(stage()).findByRole('feed', { name: 'Стрічка' });
    const field = within(stage()).getByRole('textbox', { name: 'Що у вас нового?' });

    await user.click(within(stage()).getByRole('button', { name: 'Опублікувати' }));
    expect(within(stage()).getByRole('alert').textContent).toBe('Напишіть щось або додайте вкладення.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(field);
    expect(posts()).toHaveLength(6);

    await user.type(field, 'Мій перший пост');
    await user.click(within(stage()).getByRole('button', { name: 'Опублікувати' }));
    expect(posts()).toHaveLength(7);
    const mine = posts()[0] as HTMLElement;
    expect(within(mine).getByRole('heading', { level: 3, name: 'Гість' })).toBeTruthy();
    expect(within(mine).getByText('Мій перший пост')).toBeTruthy();
    expect(within(mine).getByText(/лише на цьому пристрої/)).toBeTruthy();
    expect((field as HTMLTextAreaElement).value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(screen.getByTestId('composer-announcer').textContent).toBe('Пост додано на цьому пристрої');
    // Local state only: the demo FeedPort has no write method and the server list is unchanged.
    expect(Object.keys(adapters.feedApi)).toEqual(['listPosts']);
    expect(app.dependencies.social.feed.store.getState().posts).toHaveLength(6);

    // Own local posts can be deleted from the menu.
    await user.click(within(mine).getByRole('button', { name: 'Дії з постом: Гість' }));
    await user.click(screen.getByRole('menuitem', { name: 'Видалити пост' }));
    await waitFor(() => expect(posts()).toHaveLength(6));
    expect(screen.getByTestId('feed-announcer').textContent).toBe('Пост видалено');
  });

  it('composer: attach the current Music track (playback untouched) or a demo image; cancel resets', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    const music: MusicModuleApi = app.dependencies.music;
    await waitFor(() => expect(music.store.getState().queue.items).toHaveLength(4));
    const before = music.store.getState().queue;
    const attach = within(stage()).getByRole('button', { name: 'Додати поточний трек' }) as HTMLButtonElement;
    await waitFor(() => expect(attach.disabled).toBe(false));
    await user.click(attach);
    const composer = within(stage()).getByRole('region', { name: 'Нова публікація' });
    const current = before.items[before.currentIndex ?? 0]?.track.title ?? '';
    expect(within(composer).getByText(current)).toBeTruthy();
    expect(music.store.getState().queue).toBe(before);

    await user.click(within(composer).getByRole('button', { name: 'Додати демо-зображення' }));
    expect(within(composer).getByText(/Демо-зображення/)).toBeTruthy();
    await user.click(within(composer).getByRole('button', { name: 'Скасувати' }));
    expect(within(composer).queryByText(/Демо-зображення/)).toBeNull();
    expect(document.activeElement).toBe(within(composer).getByRole('textbox'));
  });

  it('Friends Activity: in the context panel next to Now Playing, labelled demo, with presence and the room indicator', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Музика'] });
    const panel = screen.getByRole('complementary', { name: 'Віджети' });
    const friends = within(panel).getByRole('region', { name: 'Друзі зараз' });
    expect(within(friends).getByText('Демо-статуси, не в реальному часі')).toBeTruthy();
    const items = await within(friends).findAllByRole('listitem');
    expect(items.map((item) => item.dataset.presence)).toEqual(['online', 'online', 'away', 'offline']);
    expect(items[0]?.textContent).toContain('Ірина Бондар, у мережі');
    expect(items[0]?.textContent).toContain('У кімнаті «Нічна кімната» · 6 учасників');
    expect(within(items[0] as HTMLElement).getByText('У кімнаті прослуховування')).toBeTruthy();
    expect(within(friends).queryAllByRole('button')).toHaveLength(0);
    // Now Playing comes first in the panel, Friends Activity under it.
    const nowPlaying = within(panel).getByRole('heading', { name: 'Зараз грає' });
    expect(nowPlaying.compareDocumentPosition(friends) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('state survives Chat and Music taking the main area: draft, local posts, hidden posts; Music keeps its queue', async () => {
    const user = userEvent.setup();
    const { app, path } = await renderApp('/');
    await within(stage()).findByRole('feed', { name: 'Стрічка' });
    const field = () => within(stage()).getByRole('textbox', { name: 'Що у вас нового?' }) as HTMLTextAreaElement;
    await user.type(field(), 'Опублікований');
    await user.click(within(stage()).getByRole('button', { name: 'Опублікувати' }));
    await user.type(field(), 'Чернетка');
    await user.click(within(posts()[1] as HTMLElement).getByRole('button', { name: /^Дії з постом/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Сховати пост' }));
    const queue = app.dependencies.music.store.getState().queue;

    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    await user.click(within(nav()).getByRole('link', { name: 'Музика' }));
    await waitFor(() => expect(path()).toBe('/music'));
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(within(nav()).getByRole('link', { name: 'Головна' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitForWorkspace({ dock: ['Музика'] });

    expect(field().value).toBe('Чернетка');
    expect(within(posts()[0] as HTMLElement).getByText('Опублікований')).toBeTruthy();
    expect((posts()[1] as HTMLElement).dataset.hidden).toBe('');
    expect(app.dependencies.music.store.getState().queue).toBe(queue);
  });
});
