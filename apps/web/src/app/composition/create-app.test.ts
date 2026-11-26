import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../platform/http/http-client';
import { createMemoryStorage } from '../../platform/storage/key-value-storage';
import { createApp } from './create-app';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const memory = { kind: 'memory' } as const;

describe('createApp — composition root', () => {
  it('assembles typed dependencies and a router once', () => {
    const app = createApp({ apiBaseUrl: '' }, { history: memory });
    expect(Object.keys(app.dependencies).toSorted()).toEqual(['api', 'chatSession', 'fakePlayback', 'http', 'storage', 'workspace', 'workspacePreview']);
    expect(app.dependencies.workspacePreview.conversations.length).toBeGreaterThan(0);
    expect(app.router.state.location.pathname).toBe('/');
    app.dispose();
  });

  it('accepts overrides (dependency injection by composition)', () => {
    const storage = createMemoryStorage({ k: 'v' });
    const health = vi.fn();
    const app = createApp({ apiBaseUrl: '' }, { history: memory, overrides: { storage, api: { health } } });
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
      { history: memory },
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
      { history: memory },
    );

    await expect(app.dependencies.api.health()).resolves.toEqual({ status: 'ok', service: 'riftroom-api' });
    expect(requested).toEqual(['http://api.test/api/health']);
  });

  it('rejects a response that does not match the shared contract', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({ status: 'ok', service: 'impostor' }) }, { history: memory });
    await expect(app.dependencies.api.health()).rejects.toThrow();
  });

  it('rejects non-2xx responses with an HttpError', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({}, 503) }, { history: memory });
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
