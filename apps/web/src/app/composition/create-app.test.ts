import { describe, expect, it } from 'vitest';
import { HttpError } from '../../platform/http/http-client';
import { createApp } from './create-app';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createApp().checkApiHealth', () => {
  it('requests /api/health on the configured base URL and returns the parsed contract', async () => {
    const requested: string[] = [];
    const app = createApp({
      apiBaseUrl: 'http://api.test',
      fetch: async (url) => {
        requested.push(url);
        return jsonResponse({ status: 'ok', service: 'riftroom-api' });
      },
    });

    await expect(app.checkApiHealth()).resolves.toEqual({ status: 'ok', service: 'riftroom-api' });
    expect(requested).toEqual(['http://api.test/api/health']);
  });

  it('rejects a response that does not match the shared contract', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({ status: 'ok', service: 'impostor' }) });

    await expect(app.checkApiHealth()).rejects.toThrow();
  });

  it('rejects non-2xx responses with an HttpError', async () => {
    const app = createApp({ apiBaseUrl: '', fetch: async () => jsonResponse({}, 503) });

    await expect(app.checkApiHealth()).rejects.toBeInstanceOf(HttpError);
  });
});
