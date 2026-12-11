import type { IncomingHttpHeaders } from 'node:http';
import type { RealtimeHandshakeErrorCode } from '@riftroom/contracts';

/**
 * Cross-Site WebSocket Hijacking protection (SECURITY §5): a browser always sends `Origin` with a WebSocket handshake,
 * and a page cannot forge it. The socket is opened only from an exact allowlisted origin (RIFTROOM_ALLOWED_ORIGINS);
 * no Origin, `null`, several values or any other origin is refused before the upgrade.
 */
export function isAllowedOrigin(headers: IncomingHttpHeaders, allowedOrigins: ReadonlySet<string>): boolean {
  const { origin } = headers;
  return typeof origin === 'string' && allowedOrigins.has(origin);
}

/** A refused handshake: the client receives `connect_error` with `message` = `data.code` = the code, nothing else. */
export function handshakeRefusal(code: RealtimeHandshakeErrorCode): Error & { data: { code: RealtimeHandshakeErrorCode } } {
  return Object.assign(new Error(code), { data: { code } });
}
