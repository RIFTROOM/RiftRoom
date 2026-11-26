import { act, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { waitForWorkspace } from '../test/workspace-ready';
import { AppRoot } from './AppRoot';
import { createDemoAdapters } from './composition/adapters.demo';
import { createApp } from './composition/create-app';

/*
 * The Infinite Rift as the global Workspace background (Stage 4 PR D2.5): one instance behind every
 * area, never re-created by navigation or by moving a module, inert for pointer and assistive tech.
 * (jsdom has no WebGL: the hero shows its static 2.5D fallback here; the WebGL path is covered by the
 * Storybook browser tests and Playwright.)
 */

const stage = () => screen.getByRole('main', { name: 'Головна область' });
const dock = () => screen.getByRole('complementary', { name: 'Віджети' });
const rifts = () => document.querySelectorAll<HTMLElement>('[data-slot="rift"]');

async function renderApp(path = '/') {
  const adapters = createDemoAdapters();
  const app = createApp({ apiBaseUrl: '' }, { adapters, history: { kind: 'memory', initialEntries: [path] }, overrides: { storage: createMemoryStorage() } });
  const view = render(<AppRoot app={app} />);
  await screen.findByRole('complementary', { name: 'Віджети' });
  return { app, view, adapters, path: () => app.router.state.location.pathname };
}

describe('global Rift background', () => {
  it('sits behind every area: a decorative layer outside the landmarks, before the interface in the DOM', async () => {
    await renderApp('/');
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    const layer = document.querySelector<HTMLElement>('[data-slot="workspace-background"]');
    expect(layer).not.toBeNull();
    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    expect(layer?.className).toContain('pointer-events-none');
    expect(layer?.closest('main, nav, aside, header')).toBeNull();
    expect(layer?.querySelector('a, button, input, textarea, [tabindex]')).toBeNull();
    // Never inside the Stage any more: the Stage is a transparent window onto it.
    expect(stage().querySelector('[data-slot="rift"]')).toBeNull();
    expect(rifts()).toHaveLength(1);
  });

  it('is the same element on /, /chat, /chat/:id and /music, through moves and Back / Forward', async () => {
    const user = userEvent.setup();
    const { app, path } = await renderApp('/');
    await waitForWorkspace({ dock: ['Чат', 'Музика'] });
    const rift = rifts()[0];

    await user.click(within(dock()).getByRole('button', { name: 'Відкрити чат у головній області' }));
    await waitFor(() => expect(path()).toBe('/chat'));
    for (const target of ['/chat/c1', '/chat/c2', '/music', '/']) {
      await act(() => app.router.navigate(target));
      expect(rifts()).toHaveLength(1);
      expect(rifts()[0]).toBe(rift);
    }
    // History: … /chat/c2, /music, / → Back, Back → /chat/c2 → Forward → /music.
    await act(() => app.router.navigate(-1));
    await act(() => app.router.navigate(-1));
    expect(path()).toBe('/chat/c2');
    await act(() => app.router.navigate(1));
    expect(path()).toBe('/music');
    await waitForWorkspace({ stage: ['Музика'], dock: ['Чат'] });
    expect(rifts()[0]).toBe(rift);
    expect(rift?.isConnected).toBe(true);
  });

  it('moving Chat and Music keeps their state, focus management and announcements; the Rift does not take focus', async () => {
    const user = userEvent.setup();
    const { adapters, path } = await renderApp('/chat/c1');
    await user.type(await within(stage()).findByRole('textbox', { name: 'Повідомлення' }), 'чернетка');
    await user.click(within(dock()).getByRole('button', { name: 'Відтворити' }));
    await user.click(within(stage()).getByRole('button', { name: 'Повернути чат на бічну панель' }));
    await waitFor(() => expect(path()).toBe('/'));
    await waitFor(() => expect(document.activeElement).toBe(within(dock()).getByRole('heading', { name: 'Чат' })));
    expect(screen.getByTestId('workspace-announcer').textContent).toBe('Чат повернуто на бічну панель');
    expect(document.activeElement?.closest('[data-slot="workspace-background"]')).toBeNull();

    await user.click(within(dock()).getByRole('button', { name: 'Відкрити чат у головній області' }));
    await waitFor(() => expect(path()).toBe('/chat/c1'));
    expect(((await within(stage()).findByRole('textbox', { name: 'Повідомлення' })) as HTMLTextAreaElement).value).toBe('чернетка');
    expect(adapters.playbackSession.getState().status).toBe('playing');
  });

  it('unmounting the app removes the Rift with it', async () => {
    const { app, view } = await renderApp('/');
    expect(rifts()).toHaveLength(1);
    view.unmount();
    expect(rifts()).toHaveLength(0);
    app.dispose();
  });
});
