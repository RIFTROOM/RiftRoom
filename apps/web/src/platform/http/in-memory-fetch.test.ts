import { describe, expect, it } from 'vitest';
import { createHttpClient } from './http-client';
import { createInMemoryFetch } from './in-memory-fetch';

const schema = { parse: (data: unknown) => data as { ok: boolean } };

describe('createInMemoryFetch', () => {
  it('serves registered paths through the real HttpClient, ignoring base URL and query', async () => {
    const http = createHttpClient({ baseUrl: 'http://api.test', fetch: createInMemoryFetch({ '/api/ping': () => ({ body: { ok: true } }) }) });
    await expect(http.getJson('/api/ping?x=1', schema)).resolves.toEqual({ ok: true });
  });

  it('answers 404 for unknown paths and passes custom statuses through', async () => {
    const http = createHttpClient({ baseUrl: '', fetch: createInMemoryFetch({ '/api/down': () => ({ status: 503, body: {} }) }) });
    await expect(http.getJson('/api/missing', schema)).rejects.toMatchObject({ status: 404 });
    await expect(http.getJson('/api/down', schema)).rejects.toMatchObject({ status: 503 });
  });
});
