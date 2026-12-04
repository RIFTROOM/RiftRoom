import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Logger } from 'pino';

/** What Express adds to the request once a route has matched (`baseUrl` + the route's template). */
type RoutedRequest = IncomingMessage & {
  readonly baseUrl?: string;
  readonly route?: { readonly path?: unknown };
};

/** Logged instead of the path when no route matched (404): the raw URL may carry anything. */
export const UNMATCHED_ROUTE = '<unmatched>';

const KNOWN_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

/**
 * Nest's 404 handler under the global prefix: @nestjs/platform-express mounts a router at the prefix
 * with exactly this catch-all route. Controller routes are registered with their full path
 * (`/api/health`), so only the not-found handler matches it — a 404 test pins this down.
 */
const NEST_NOT_FOUND_ROUTE = '*path';

/**
 * The route template (`/api/health`, later e.g. `/api/users/:id`) — never the concrete URL, so no
 * query string, id or token from the path reaches the log.
 */
function routeTemplate(request: RoutedRequest): string {
  const path = request.route?.path;
  if (typeof path !== 'string' || path === NEST_NOT_FOUND_ROUTE) return UNMATCHED_ROUTE;
  return `${request.baseUrl ?? ''}${path}`;
}

/**
 * One structured record per completed HTTP request: method, route template, status and duration.
 * Deliberately nothing else — no URL, query, headers (Authorization, cookies), bodies or client address.
 */
export function requestLogging(logger: Logger) {
  return (request: RoutedRequest, response: ServerResponse, next: () => void): void => {
    const started = process.hrtime.bigint();
    response.once('finish', () => {
      const method = request.method ?? '';
      logger.info(
        {
          http: {
            method: KNOWN_METHODS.has(method) ? method : 'OTHER',
            route: routeTemplate(request),
            statusCode: response.statusCode,
            durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100,
          },
        },
        'request completed',
      );
    });
    next();
  };
}
