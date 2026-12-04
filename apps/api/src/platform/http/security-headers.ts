import type { IncomingMessage, ServerResponse } from 'node:http';
import helmet from 'helmet';

/** Browser features the API never needs (SECURITY §6). */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=()';

/**
 * Security headers of every API response (SECURITY §6, Helmet 8.3.0):
 * - `Strict-Transport-Security` (Helmet default: one year, sub-domains) — browsers honour it only over
 *   HTTPS, so local HTTP development is unaffected;
 * - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
 *   `X-Frame-Options: DENY`, `Permissions-Policy` without camera, microphone and geolocation;
 * - `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy: same-origin` and the rest of Helmet's
 *   defaults; `X-Powered-By` removed.
 *
 * No Content-Security-Policy here: the API answers JSON only, and the CSP rollout for the web app
 * (SECURITY §7, served by Nginx) is a separate step.
 */
export function securityHeaders() {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'deny' },
  });
  return (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): void => {
    response.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
    helmetMiddleware(request, response, next);
  };
}
