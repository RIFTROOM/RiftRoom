import { AUTH_ROUTES } from '@riftroom/contracts';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createFakeRealtimeSocket, type FakeRealtimeSocket } from '../platform/realtime/fake-realtime-socket';
import { createMemoryStorage } from '../platform/storage/key-value-storage';
import { AppRoot } from './AppRoot';
import { createLocalApiAdapters } from './composition/adapters.local-api';
import { createApp } from './composition/create-app';

/*
 * Stage 7.2 through the real composition, router, Workspace and Auth: ONE realtime socket per app, started only for a
 * signed-in account, never re-created by navigation or by moving a widget between the Stage and the dock, and handed
 * back to Auth when the server ends the session. The server is a fake `fetch` and a fake socket (the real browser ↔ API
 * scenario is e2e-real/realtime-real.spec.ts).
 */
const USER = { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена Коваль' };
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function renderApp(initial: 'authenticated' | 'anonymous') {
  const server = { state: initial as 'authenticated' | 'anonymous', sessionReads: 0 };
  const fetch = async (path: string, init: RequestInit) => {
    if (`${init.method ?? 'GET'} ${path}` !== `GET ${AUTH_ROUTES.session}`) throw new Error(`unexpected ${path}`);
    server.sessionReads += 1;
    return json(200, server.state === 'authenticated' ? { status: 'authenticated', user: USER } : { status: 'anonymous' });
  };
  const sockets: FakeRealtimeSocket[] = [];
  const realtimeSocket = () => {
    const socket = createFakeRealtimeSocket();
    sockets.push(socket);
    return socket;
  };
  const app = createApp({ apiBaseUrl: '' }, { adapters: createLocalApiAdapters({ fetch, realtimeSocket }), history: { kind: 'memory', initialEntries: ['/'] }, overrides: { storage: createMemoryStorage() } });
  render(<AppRoot app={app} />);
  return { app, server, sockets };
}

describe('realtime in the account mode (Stage 7.2)', () => {
  it('a guest opens no connection', async () => {
    const { app, sockets } = renderApp('anonymous');
    await waitFor(() => expect(app.dependencies.auth.store.getState().status).toBe('guest'));
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.connects).toBe(0);
    app.dispose();
  });

  it('one socket, one connection across navigation and widget moves; the clock syncs on connect', async () => {
    const { app, sockets } = renderApp('authenticated');
    await waitFor(() => expect(app.dependencies.realtime?.status()).toBe('connecting'));
    const [socket] = sockets as [FakeRealtimeSocket];
    socket.answer = () => Promise.resolve({ ok: true, data: { serverTime: Date.now() + 60_000 } });
    socket.serverConnect();
    await waitFor(() => expect(app.dependencies.clock.offsetMs()).not.toBeNull());
    expect(socket.requests.every(({ name }) => name === 'time.ping')).toBe(true);
    expect(app.dependencies.clock.now() - Date.now()).toBeGreaterThan(55_000);

    const { workspace } = app.dependencies;
    for (const path of ['/chat/c1', '/music', '/', '/chat']) await app.router.navigate(path);
    workspace.useCases.openInStage('music');
    workspace.useCases.returnToDock('music');
    workspace.useCases.goHome();
    await screen.findByRole('navigation', { name: 'Основна навігація' });

    expect(sockets).toHaveLength(1);
    expect(socket.connects).toBe(1);
    expect(socket.disconnects).toBe(0);
    expect(app.dependencies.realtime?.status()).toBe('online');
    app.dispose();
    expect(socket.connected).toBe(false);
  });

  it('the server ends the session: Auth reads it again, the tab becomes a guest, nothing reconnects', async () => {
    const { app, server, sockets } = renderApp('authenticated');
    await waitFor(() => expect(app.dependencies.realtime?.status()).toBe('connecting'));
    const [socket] = sockets as [FakeRealtimeSocket];
    socket.serverConnect();
    const reads = server.sessionReads;
    server.state = 'anonymous';
    socket.serverEvent('session.ended', {});
    socket.serverDisconnect('io server disconnect');
    await waitFor(() => expect(app.dependencies.auth.store.getState().status).toBe('guest'));
    expect(server.sessionReads).toBe(reads + 1);
    expect(app.dependencies.realtime?.status()).toBe('idle');
    expect(socket.connects).toBe(1);
    app.dispose();
  });

  it('a refused handshake while Auth still sees the account: one fresh attempt, then it waits', async () => {
    const { app, sockets } = renderApp('authenticated');
    await waitFor(() => expect(app.dependencies.realtime?.status()).toBe('connecting'));
    const [socket] = sockets as [FakeRealtimeSocket];
    socket.serverRefuse('UNAUTHENTICATED');
    await waitFor(() => expect(socket.connects).toBe(2));
    socket.serverRefuse('UNAUTHENTICATED');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(socket.connects).toBe(2);
    expect(app.dependencies.realtime?.status()).toBe('refused');
    app.dispose();
  });
});
