import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createDemoAdapters } from './composition/adapters.demo';
import { createApp, type AppAdapters } from './composition/create-app';

/*
 * The Chat module inside the app (Stage 4 PR D1): wired by the composition root, shown through the
 * Workspace's DockableSurface, driven by the URL. Demo adapter, in memory — nothing is sent anywhere.
 */

const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });
const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const composer = async () => (await within(stage()).findByRole('textbox', { name: 'Повідомлення' })) as HTMLTextAreaElement;
const conversationList = (root: HTMLElement) => within(within(root).getByRole('list', { name: 'Розмови' })).getAllByRole('button').map((b) => b.textContent ?? '');

/** The demo adapter, observed: counts the port calls without changing the answers. */
function spiedAdapters(): AppAdapters & { calls: { conversations: number; messages: string[] } } {
  const demo = createDemoAdapters();
  const { chatApi } = demo;
  const calls = { conversations: 0, messages: [] as string[] };
  return {
    ...demo,
    calls,
    chatApi: {
      listConversations: () => {
        calls.conversations += 1;
        return chatApi.listConversations();
      },
      listMessages: (id) => {
        calls.messages.push(id);
        return chatApi.listMessages(id);
      },
    },
  };
}

async function renderApp(path: string, { storage = createMemoryStorage(), adapters = createDemoAdapters() }: { storage?: KeyValueStorage; adapters?: AppAdapters } = {}) {
  const app = createApp({ apiBaseUrl: '' }, { adapters, history: { kind: 'memory', initialEntries: [path] }, overrides: { storage } });
  const view = render(<AppRoot app={app} />);
  await screen.findByRole('navigation', { name: 'Основна навігація' });
  return { app, view, path: () => app.router.state.location.pathname };
}

describe('Chat module in the Workspace', () => {
  it('opens from the sidebar as a section of its own and closes back to Home; the module and its list are created once', async () => {
    const user = userEvent.setup();
    const adapters = spiedAdapters();
    const { app, path } = await renderApp('/', { adapters });
    const chat = app.dependencies.chat;
    await waitForWorkspace({ dock: ['Музика'] });
    // D-15: Home is not taken by a messenger — the Chat is not in the context panel.
    expect(within(dock()).queryByRole('heading', { name: 'Чат' })).toBeNull();

    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(path()).toBe('/chat');
    expect(await within(stage()).findByText('Оберіть розмову, щоб побачити повідомлення.')).toBeTruthy();
    expect(conversationList(stage())).toHaveLength(4);

    await user.click(within(stage()).getByRole('button', { name: 'Закрити чат' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitForWorkspace({ dock: ['Музика'] });
    expect(screen.queryAllByRole('heading', { name: 'Чат' })).toHaveLength(0);
    expect(app.dependencies.chat).toBe(chat);
    expect(adapters.calls.conversations).toBe(1);
    app.dispose();
  });

  it('/chat/c1 and /chat/c2 show their own messages; each conversation is fetched once', async () => {
    const adapters = spiedAdapters();
    const { app } = await renderApp('/chat/c1', { adapters });
    expect(await within(stage()).findByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeTruthy();
    expect(within(stage()).getByRole('button', { name: /Олексій Коваль/ }).getAttribute('aria-current')).toBe('true');

    await act(() => app.router.navigate('/chat/c2'));
    expect(await within(stage()).findByText('Можемо ввечері зібратися в кімнаті', { selector: 'p' })).toBeTruthy();
    expect(within(stage()).queryByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeNull();
    expect(within(stage()).getByRole('button', { name: /Марія Шевчук/ }).getAttribute('aria-current')).toBe('true');

    await act(() => app.router.navigate('/chat/c1'));
    expect(await within(stage()).findByText('Друга сторона просто космос. Зберемося ввечері в кімнаті?')).toBeTruthy();
    expect(adapters.calls.messages).toEqual(['c1', 'c2']);
    app.dispose();
  });

  it('Back / Forward between conversations restore the conversation and its own draft', async () => {
    const user = userEvent.setup();
    const { app, path } = await renderApp('/chat/c1');
    await user.type(await composer(), 'чернетка c1');
    await user.click(within(stage()).getByRole('button', { name: /Марія Шевчук/ }));
    await waitFor(() => expect(path()).toBe('/chat/c2'));
    expect((await composer()).value).toBe('');
    await user.type(await composer(), 'чернетка c2');

    await act(() => app.router.navigate(-1));
    expect(path()).toBe('/chat/c1');
    await waitFor(async () => expect((await composer()).value).toBe('чернетка c1'));
    await act(() => app.router.navigate(1));
    expect(path()).toBe('/chat/c2');
    await waitFor(async () => expect((await composer()).value).toBe('чернетка c2'));
    expect(app.dependencies.chat.store.getState().drafts).toEqual({ c1: 'чернетка c1', c2: 'чернетка c2' });
    app.dispose();
  });

  it('an unknown conversation (/chat/zzz) opens the Chat without a selection and without a fetch, saying it is not found', async () => {
    const adapters = spiedAdapters();
    const { app } = await renderApp('/chat/zzz', { adapters });
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    // The page says the conversation does not exist (not a silent empty pane).
    expect(await within(stage()).findByText('Такої розмови немає. Оберіть іншу зі списку.')).toBeTruthy();
    for (const button of within(within(stage()).getByRole('list', { name: 'Розмови' })).getAllByRole('button')) {
      expect(button.getAttribute('aria-current')).toBeNull();
    }
    expect(adapters.calls.messages).toEqual([]);
    app.dispose();
  });

  it('search filters the list (title or last message) and survives closing and reopening the Chat', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/chat');
    await user.type(await within(stage()).findByRole('searchbox', { name: 'Пошук розмов' }), 'кімнат');
    await waitFor(() => expect(conversationList(stage())).toHaveLength(1));
    expect(conversationList(stage())[0]).toContain('Марія Шевчук');

    await user.click(within(stage()).getByRole('button', { name: 'Закрити чат' }));
    await waitForWorkspace({ dock: ['Музика'] });
    await user.click(within(nav()).getByRole('link', { name: 'Чат' }));
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    expect(conversationList(stage())).toHaveLength(1);
    await user.clear(within(stage()).getByRole('searchbox', { name: 'Пошук розмов' }));
    expect(conversationList(stage())).toHaveLength(4);
    app.dispose();
  });

  it('a reload (a new app over the same storage) reopens the deep link and refetches; drafts live in memory only', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const first = await renderApp('/chat/c2', { storage });
    await user.type(await composer(), 'не надіслано');
    first.view.unmount();
    first.app.dispose();

    const adapters = spiedAdapters();
    const second = await renderApp('/chat/c2', { storage, adapters });
    expect(await within(stage()).findByText('Можемо ввечері зібратися в кімнаті', { selector: 'p' })).toBeTruthy();
    expect((await composer()).value).toBe('');
    expect(adapters.calls).toEqual({ conversations: 1, messages: ['c2'] });
    second.app.dispose();
  });

  it('is isolated from Music: Chat actions leave the playback engine alone, Music moves leave the Chat state alone', async () => {
    const user = userEvent.setup();
    const { app } = await renderApp('/chat', { adapters: createDemoAdapters({ ticking: false }) });
    const { player } = app.dependencies.music;
    await user.click(await within(dock()).findByRole('button', { name: 'Відтворити' }));
    await waitFor(() => expect(player.getState().phase).toBe('playing'));
    const playback = player.getState();
    const notify = vi.fn();
    const unsubscribe = player.subscribe(notify);

    await user.click(await within(stage()).findByRole('button', { name: /Марія Шевчук/ }));
    await user.type(await composer(), 'привіт');
    await user.click(within(stage()).getByRole('button', { name: /Данило Кравець/ }));
    await user.type(within(stage()).getByRole('searchbox', { name: 'Пошук розмов' }), 'Д');
    expect(notify).not.toHaveBeenCalled();
    expect(player.getState()).toBe(playback);
    unsubscribe();

    const chatState = app.dependencies.chat.store.getState();
    await act(() => app.router.navigate('/music'));
    await waitForWorkspace({ stage: ['Музика'] });
    await user.click(within(screen.getByRole('region', { name: 'Плеєр' })).getByRole('button', { name: 'Пауза' }));
    await act(() => app.router.navigate('/'));
    expect(app.dependencies.chat.store.getState()).toBe(chatState);
    app.dispose();
  });

  it('the Chat page: list and conversation side by side; sending is honestly unavailable, drafts stay per conversation', async () => {
    const user = userEvent.setup();
    await renderApp('/chat/c1');
    await waitForWorkspace({ stage: ['Чат'], dock: ['Музика'] });
    const page = within(stage()).getByRole('region', { name: 'Чат' });
    expect(within(page).getByRole('region', { name: 'Розмови' })).toBeTruthy();
    expect(within(page).getByRole('heading', { level: 3, name: 'Олексій Коваль' })).toBeTruthy();
    const send = within(page).getByRole('button', { name: 'Надіслати — незабаром' }) as HTMLButtonElement;
    await user.type(await composer(), 'чернетка c1');
    expect(send.disabled).toBe(true);
    expect(within(page).getByText(/надсилання з’явиться разом із сервером чату/)).toBeTruthy();

    await user.click(within(page).getByRole('button', { name: /Марія Шевчук/ }));
    await waitFor(() => expect(within(page).getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toBeTruthy());
    expect((await composer()).value).toBe('');
    await user.click(within(page).getByRole('button', { name: /Олексій Коваль/ }));
    await waitFor(async () => expect((await composer()).value).toBe('чернетка c1'));
  });
});
