import { API_SERVICE_NAME } from '@riftroom/contracts';
import { pino, type DestinationStream, type Logger } from 'pino';

/**
 * Field names that must never reach a log in clear text. The API logs only fields it builds itself
 * (see request-logging.ts), so nothing here is expected to appear — redaction is the second line of
 * defence for a future log call that passes headers, a body or a config object by mistake.
 */
const SECRET_KEYS = [
  'authorization',
  'cookie',
  'set-cookie',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'apiKey',
  'x-api-key',
] as const;

export const REDACTED = '[REDACTED]';

/** The key itself, one and two levels deep (e.g. `req.headers.authorization`). */
export const REDACT_PATHS: readonly string[] = SECRET_KEYS.flatMap((key) => {
  const property = /^[A-Za-z_$][\w$]*$/.test(key) ? `.${key}` : `["${key}"]`;
  const top = property.startsWith('.') ? key : property;
  return [top, `*${property}`, `*.*${property}`];
});

/**
 * Structured JSON logs (one object per line) for the API, written to stdout by default. Tests pass
 * their own destination to read the exact JSON.
 */
export function createApiLogger(destination: DestinationStream = pino.destination(1)): Logger {
  return pino(
    {
      base: { service: API_SERVICE_NAME },
      level: 'info',
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: [...REDACT_PATHS], censor: REDACTED },
    },
    destination,
  );
}
