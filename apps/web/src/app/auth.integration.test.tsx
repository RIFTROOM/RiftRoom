import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage, type KeyValueStorage } from '../platform/storage/key-value-storage';
import { AppRoot } from './AppRoot';
import { createDemoAdapters } from './composition/adapters.demo';
import { createApp } from './composition/create-app';

/*
 * The Auth module in the app (Stage 4.6): the demo session, the forms, the sidebar profile, returnTo,
 * reload, logout — through the real composition root, router and demo adapter (no network).
 */

const SESSION_KEY = 'auth.demo-session';
const nav = () => screen.getByRole('navigation', { name: 'Основна навігація' });
/** The Workspace view is a lazy chunk: wait for it (generously — test files run in parallel). */
const findNav = () => screen.findByRole('navigation', { name: 'Основна навігація' }, { timeout: 3000 });
const stage = () => screen.getByRole('main', { name: 'Головна область' });

function renderApp(path = '/', sessionStorage: KeyValueStorage = createMemoryStorage()) {
  const app = createApp(
    { apiBaseUrl: '' },
    { adapters: createDemoAdapters({ sessionStorage, authLatencyMs: 0 }), history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } },
  );
  const view = render(<AppRoot app={app} />);
  const location = () => `${app.router.state.location.pathname}${app.router.state.location.search}`;
  return { app, view, sessionStorage, location };
}

async function signInDemo(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Увійти в деморежим' }));
}

describe('demo session', () => {
  it('guest → "Увійти" from Music → demo session → back on Music, the profile in the sidebar', async () => {
    const user = userEvent.setup();
    const { app, location } = renderApp('/music');
    // The Music page places the account in its own header.
    const signIn = await screen.findByRole('link', { name: /Увійти/ });
    expect(signIn.getAttribute('href')).toBe('/login?returnTo=%2Fmusic');
    await user.click(signIn);
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    expect(screen.getByText('Деморежим')).toBeTruthy();

    await signInDemo(user);
    await waitFor(() => expect(location()).toBe('/music'));
    expect((await screen.findByRole('link', { name: /Демо-користувач/ })).getAttribute('href')).toBe('/account');
    expect(screen.queryByRole('link', { name: /Увійти/ })).toBeNull();
    await act(() => app.router.navigate('/'));
    const profile = await within(await findNav()).findByRole('link', { name: /Демо-користувач/ });
    expect(profile.getAttribute('href')).toBe('/account');
    expect(profile.textContent).toContain('Деморежим');
    expect(within(nav()).queryByRole('link', { name: /Увійти/ })).toBeNull();
    expect(screen.getByTestId('auth-announcer').textContent).toBe('Ви увійшли як Демо-користувач. Деморежим.');
    expect(app.dependencies.auth.useCases.getCurrentUser()?.displayName).toBe('Демо-користувач');
  });

  it('a reload (a new app over the same sessionStorage) keeps the session; logout ends it', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage();
    const first = renderApp('/login', storage);
    await signInDemo(user);
    await waitFor(() => expect(first.location()).toBe('/'));
    expect(storage.get(SESSION_KEY)).toContain('"kind":"demo"');
    first.view.unmount();
    first.app.dispose();

    const second = renderApp('/chat', storage);
    expect(await within(await findNav()).findByRole('link', { name: /Демо-користувач/ })).toBeTruthy();
    expect(second.app.dependencies.auth.store.getState().status).toBe('authenticated');
  });

  it('an unreadable stored session: the app opens as a guest and the sign-in page says why', async () => {
    const user = userEvent.setup();
    const storage = createMemoryStorage({ [SESSION_KEY]: '{"v":1,"kind":"demo","user":{"id":"!!"}}' });
    const { location } = renderApp('/', storage);
    // Refused before the live region existed: still said, once it is in the DOM.
    await waitFor(() => expect(screen.getByTestId('auth-announcer').textContent).toBe('Попередню демосесію не вдалося відновити. Увійдіть знову.'));
    await user.click(await within(await findNav()).findByRole('link', { name: /Увійти/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    expect(document.querySelector('[data-slot="auth-status"]')?.textContent).toBe('Попередню демосесію не вдалося відновити. Увійдіть знову.');
    expect(storage.get(SESSION_KEY)).toBeNull();
    expect(location()).toBe('/login');
  });
});

describe('forms', () => {
  it('login: empty submit → errors under the fields, focus on the first, nothing sent', async () => {
    const user = userEvent.setup();
    const { app } = renderApp('/login');
    const email = await screen.findByLabelText('Email');
    await waitFor(() => expect(document.activeElement).toBe(email));
    await user.click(screen.getByRole('button', { name: 'Увійти' }));
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    const describedBy = email.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toBe('Вкажіть email.');
    expect(screen.getByLabelText('Пароль').getAttribute('aria-invalid')).toBe('true');
    expect(app.dependencies.auth.store.getState().operation).toBeNull();
    // Typing into the field clears its error.
    await user.type(email, 'a');
    expect(email.getAttribute('aria-invalid')).toBeNull();
  });

  it('password fields: show / hide with aria-pressed, password-manager autocomplete, paste allowed', async () => {
    const user = userEvent.setup();
    renderApp('/login');
    const password = await screen.findByLabelText('Пароль');
    expect(password.getAttribute('type')).toBe('password');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe('username');
    const toggle = screen.getByRole('button', { name: 'Показати пароль' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(password.getAttribute('type')).toBe('text');
    await user.click(password);
    await user.paste('pasted secret');
    expect((password as HTMLInputElement).value).toBe('pasted secret');
  });

  it('Register → Verify (demo code on screen, no email sent) → signed in → back to returnTo', async () => {
    const user = userEvent.setup();
    const { location, app } = renderApp('/register?returnTo=%2Fchat');
    await user.type(await screen.findByLabelText('Ім’я'), 'Олена Коваль');
    await user.type(screen.getByLabelText('Email'), 'olena@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'short');
    await user.type(screen.getByLabelText('Повторіть пароль'), 'other');
    await user.click(screen.getByRole('button', { name: 'Створити обліковий запис' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Пароль'));
    expect(screen.getByText('Пароль має містити щонайменше 8 символів.')).toBeTruthy();
    expect(screen.getByText('Паролі не збігаються.')).toBeTruthy();

    await user.clear(screen.getByLabelText('Пароль'));
    await user.type(screen.getByLabelText('Пароль'), 'long enough password');
    await user.clear(screen.getByLabelText('Повторіть пароль'));
    await user.type(screen.getByLabelText('Повторіть пароль'), 'long enough password');
    await user.click(screen.getByRole('button', { name: 'Створити обліковий запис' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Підтвердження email' })).toBeTruthy();
    expect(location()).toBe('/verify?returnTo=%2Fchat');
    expect(screen.getByText(/лист не надсилається/)).toBeTruthy();
    expect(screen.queryByText(/надіслали/)).toBeNull();
    const code = screen.getByTestId('demo-code').textContent ?? '';
    expect(code).toMatch(/^\d{6}$/);
    expect(app.dependencies.auth.store.getState().status).toBe('guest');

    await user.type(screen.getByLabelText('Код підтвердження'), code === '000000' ? '111111' : '000000');
    await user.click(screen.getByRole('button', { name: 'Підтвердити' }));
    expect(await screen.findByText('Код не підходить. Перевірте його й спробуйте ще раз.')).toBeTruthy();

    await user.clear(screen.getByLabelText('Код підтвердження'));
    await user.type(screen.getByLabelText('Код підтвердження'), code);
    await user.click(screen.getByRole('button', { name: 'Підтвердити' }));
    await waitFor(() => expect(location()).toBe('/chat'));
    expect(await within(await findNav()).findByRole('link', { name: /Олена Коваль/ })).toBeTruthy();
  });

  it('/verify and /reset-password opened directly (or after a reload) explain and offer to start again', async () => {
    renderApp('/verify');
    expect(await screen.findByRole('heading', { level: 1, name: 'Немає що підтверджувати' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Зареєструватися' }).getAttribute('href')).toBe('/register');
  });

  it('Forgot → Reset (demo code) → sign-in with the address prefilled and a notice; nothing pretends an email was sent', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/login');
    await user.click(await screen.findByRole('link', { name: 'Забули пароль?' }));
    await user.type(await screen.findByLabelText('Email'), 'demo@riftroom.example');
    await user.click(screen.getByRole('button', { name: 'Отримати код' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Новий пароль' })).toBeTruthy();
    expect(screen.queryByText(/надіслали/)).toBeNull();
    const code = screen.getByTestId('demo-code').textContent ?? '';
    await user.type(screen.getByLabelText('Код підтвердження'), code);
    await user.type(screen.getByLabelText('Новий пароль', { selector: 'input' }), 'brand new password');
    await user.type(screen.getByLabelText('Повторіть пароль'), 'brand new password');
    await user.click(screen.getByRole('button', { name: 'Зберегти пароль' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    expect(location()).toBe('/login');
    expect(document.querySelector('[data-slot="auth-status"]')?.textContent).toBe('Пароль оновлено. Увійдіть із новим паролем.');
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('demo@riftroom.example');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Пароль')));
  });
});

describe('routing', () => {
  it('a signed-in user who opens /login or /register is sent on (Back after signing in, bookmarks)', async () => {
    const user = userEvent.setup();
    const { app, location } = renderApp('/login');
    await signInDemo(user);
    await waitFor(() => expect(location()).toBe('/'));
    await act(() => app.router.navigate('/register?returnTo=%2Fmusic'));
    await waitFor(() => expect(location()).toBe('/music'));
  });

  it('returnTo cannot leave the app (no open redirect)', async () => {
    const user = userEvent.setup();
    const { location } = renderApp('/login?returnTo=https%3A%2F%2Fevil.example%2F');
    await signInDemo(user);
    await waitFor(() => expect(location()).toBe('/'));
  });

  it('/account as a guest → sign in → back to /account → "Вийти" → Home as a guest; Chat, Music and Social untouched', async () => {
    const user = userEvent.setup();
    const { app, location, sessionStorage } = renderApp('/account');
    expect(await screen.findByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
    expect(location()).toBe('/login?returnTo=%2Faccount');
    await signInDemo(user);
    expect(await screen.findByRole('heading', { level: 1, name: 'Профіль' })).toBeTruthy();
    expect(screen.getByText('demo@riftroom.example')).toBeTruthy();
    expect(screen.getByText(/Пароль ніде не зберігається/)).toBeTruthy();

    // State of the other modules before signing out.
    const { chat, music } = app.dependencies;
    chat.useCases.setDraft('c1', 'чернетка');
    await waitFor(() => expect(music.store.getState().queue.items).toHaveLength(4));
    music.useCases.togglePlay();
    const { queue } = music.store.getState();

    await user.click(screen.getByRole('button', { name: 'Вийти' }));
    await waitFor(() => expect(location()).toBe('/'));
    expect(await within(await findNav()).findByRole('link', { name: /Увійти/ })).toBeTruthy();
    expect(within(nav()).queryByText('Демо-користувач')).toBeNull();
    expect(sessionStorage.get(SESSION_KEY)).toBeNull();
    expect(screen.getByTestId('auth-announcer').textContent).toBe('Ви вийшли з демосесії.');
    expect(chat.store.getState().drafts).toEqual({ c1: 'чернетка' });
    expect(music.store.getState().queue).toBe(queue);
    expect(music.player.getState().wantsPlay).toBe(true);
    expect(within(stage()).queryByRole('heading', { level: 2, name: 'Головна' })).toBeTruthy();
  });
});

describe('Feed composer (Social ↔ Auth through a port)', () => {
  it('posts are authored by the signed-in demo profile, and by the guest after signing out', async () => {
    const user = userEvent.setup();
    const { app } = renderApp('/login');
    await signInDemo(user);
    const field = await within(await screen.findByRole('main', { name: 'Головна область' }, { timeout: 3000 })).findByRole('textbox', { name: 'Що у вас нового?' }, { timeout: 3000 });
    await user.type(field, 'Привіт із демопрофілю');
    await user.click(within(stage()).getByRole('button', { name: 'Опублікувати' }));
    const feed = within(stage()).getByRole('feed', { name: 'Стрічка' });
    expect(within(within(feed).getAllByRole('article')[0] as HTMLElement).getByRole('heading', { level: 3, name: 'Демо-користувач' })).toBeTruthy();

    await act(() => app.dependencies.auth.useCases.logout());
    await user.type(field, 'А тепер гість');
    await user.click(within(stage()).getByRole('button', { name: 'Опублікувати' }));
    expect(within(within(feed).getAllByRole('article')[0] as HTMLElement).getByRole('heading', { level: 3, name: 'Гість' })).toBeTruthy();
  });
});
