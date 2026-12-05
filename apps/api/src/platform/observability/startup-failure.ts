import type { Logger } from 'pino';
import { ApiConfigError } from '../config/api-config.js';

export const STARTUP_EVENTS = Object.freeze({
  configInvalid: 'api.config_invalid',
  startFailed: 'api.start_failed',
});

/**
 * Logs why the Nest application could not be created (main.ts), as one fatal record:
 *
 * - an ApiConfigError thrown while a module loads its settings (`RIFTROOM_AUTH_HTTP=enabled` without the mail
 *   settings, say) — its keys and our own requirement texts, never a value, so the operator sees what to fix;
 * - anything else — a fixed record only: a driver's message, stack or cause may carry a connection URL.
 *
 * Nest's own handler has already logged its generic `nest.error`; PinoNestLogger forwards no free-form text.
 */
export function reportStartupFailure(logger: Logger, error: unknown): void {
  if (error instanceof ApiConfigError) {
    const problems = error.problems.map(({ key, requirement }) => ({ key, requirement }));
    logger.fatal({ event: STARTUP_EVENTS.configInvalid, problems }, 'Invalid API configuration');
    return;
  }
  logger.fatal({ event: STARTUP_EVENTS.startFailed }, 'The API could not start');
}
