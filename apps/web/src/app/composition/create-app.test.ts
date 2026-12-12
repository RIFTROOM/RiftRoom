import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../platform/http/http-client';
import { createMemoryStorage } from '../../platform/storage/key-value-storage';
import { createApp } from './create-app';
import { createDemoAdapters } from './adapters.demo';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const memory = { kind: 'memory' } as const;

describe('createApp — composition root', () => {
  it('assembles typed dependencies and a router once', () => {
    const app = createApp({ apiBaseUrl: '' }, { adapters: createDemoAdapters(), history: memory });
    expect(Object.keys(app.dependencies).toSorted()).toEqual(['api', 'auth', 'chat', 'clock', 'http', 'music', 'realtime', 'social', 'storage', 'workspace']);
    // The demo has no server: no realtime connection, the local clock.
    expect(app.dependencies.realtime).toBeNull();
    expect(app.router.state.location.pathname).toBe('/');
    app.dispose();
  });

  it('wires the Chat module to the adapter it is given and stops it on dispose', async () => {
    let release: (() => void) | undefined;
    const chatApi = {
      listConversations: () => new Promise<never[]>((resolve) => (release = () => resolve([]))),
      listMessages: async () => [],
    };
    const app = createApp({ apiBaseUrl: '' }, { adapters: { ...createDemoAdapters(), chatApi }, history: memory });
    expect(app.dependencies.chat.store.getState().conversationsStatus).toBe('loading');
    app.dispose();
    release?.();
    await Promise.resolve();
    // Disposed: the late answer of the adapter is dropped.
    expect(app.dependencies.chat.store.getState().conversationsStatus).toBe('loading');
  });

  it('wires the Music module to its adapters; the playback session lives until the app is disposed', async () => {
    const adapters = createDemoAdapters();
    const dispose = vi.spyOn(adapters, 'dispose');
    const app = createApp({ apiBaseUrl: '' }, { adapters, history: memory });
    const { music } = app.dependencies;
    expect(music.playbackSessionId).toBe(adapters.playbackSession.id);
    await vi.waitFor(() => expect(music.store.getState().queueStatus).toBe('ready'));
    const listener = vi.fn();
    music.useCases.subscribeToPlayback(listener);
    expect(adapters.playbackSession.subscriberCount).toBe(1);

    app.dispose();
    app.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(adapters.playbackSession.disposed).toBe(true);
    expect(adapters.playbackSession.subscriberCount).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('accepts overrides (dependency injection by composition)', () => {
    const storage = createMemoryStorage({ k: 'v' });
    const health = vi.fn();
    const app = createApp({ apiBaseUrl: '' }, { adapters: createDemoAdapters(), history: memory, overrides: { storage, api: { health } } });
    expect(app.dependencies.storage).toBe(storage);
    expect(app.dependencies.api.health).toBe(health);
    app.dispose();
  });

  it('dispose() stops the router and aborts in-flight requests, and is idempotent', async () => {
    let signal: AbortSignal | undefined;
    const app = createApp(
      {
        apiBaseUrl: '',
        fetch: (_url, init) => {
          signal = init?.signal ?? undefined;
          return new Promise(() => {});
        },
      },
      { adapters: createDemoAdapters(), history: memory },
    );
    void app.dependencies.api.health().catch(() => {});
    await Promise.resolve();
    const routerDispose = vi.spyOn(app.router, 'dispose');
    app.dispose();
    app.dispose();
    expect(routerDispose).toHaveBeenCalledTimes(1);
    expect(signal?.aborted).toBe(true);
  });
});

describe('createApp().dependencies.api.health', () => {
  it('requests /api/health on the configured base URL and returns the parsed contract', async () => {
    const requested: string[] = [];
    const app = createApp(
      {
        apiBaseUrl: 'http://api.test',
        fetch: async (url) => {
          requested.push(url);
          return jsonResponse({ status: 'ok', service: 'riftroom-api' });
        },
      },
      { adapters: createDemoAdapters(), history: memory },
    );

    await expect(app.dependencies.api.health()).resolves.toEqual({ status: 'ok', service: 'riftroom-api' });
    expect(requested).toEqual(['http://api.test/api/health']);
  });

  it('rejects a response that does not match the shared contract', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({ status: 'ok', service: 'impostor' }) }, { adapters: createDemoAdapters(), history: memory });
    await expect(app.dependencies.api.health()).rejects.toThrow();
  });

  it('rejects non-2xx responses with an HttpError', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({}, 503) }, { adapters: createDemoAdapters(), history: memory });
    await expect(app.dependencies.api.health()).rejects.toBeInstanceOf(HttpError);
  });
});

describe('readAppConfig', () => {
  it('uses the same origin unless VITE_API_BASE_URL is set', async () => {
    const { readAppConfig } = await import('./app-config');
    expect(readAppConfig({})).toEqual({ apiBaseUrl: '' });
    expect(readAppConfig({ VITE_API_BASE_URL: 'https://api.example' })).toEqual({ apiBaseUrl: 'https://api.example' });
  });
});
