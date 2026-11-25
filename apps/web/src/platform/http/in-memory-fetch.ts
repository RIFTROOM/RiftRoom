import type { FetchLike } from './http-client';

export type InMemoryRoute = (init?: RequestInit) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>;

/**
 * A `fetch` that answers from a table of `path → handler`, without the network. Lets the
 * composition root run the app (and tests) with no backend; unknown paths answer 404.
 * Paths are matched without the base URL and query string.
 */
export function createInMemoryFetch(routes: Readonly<Record<string, InMemoryRoute>>): FetchLike {
  return async (input, init) => {
    const { pathname } = new URL(input, 'http://in-memory.invalid');
    const route = routes[pathname];
    if (!route) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    const { status = 200, body } = await route(init);
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
}
