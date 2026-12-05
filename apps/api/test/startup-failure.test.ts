import { describe, expect, it } from 'vitest';
import { ApiConfigError } from '../src/platform/config/api-config.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { reportStartupFailure, STARTUP_EVENTS } from '../src/platform/observability/startup-failure.js';

function capture() {
  const lines: string[] = [];
  const logger = createApiLogger({ write: (line: string) => void lines.push(line) });
  return { logger, lines, records: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

const MARKER = 'postgresql://ci:SECRET-MARKER-91c2@db.internal:5432/riftroom';

describe('reportStartupFailure', () => {
  it('an ApiConfigError: one fatal record with the keys and requirements — never a value', () => {
    const { logger, lines, records } = capture();
    reportStartupFailure(
      logger,
      new ApiConfigError([
        { key: 'RIFTROOM_SMTP_URL', requirement: 'is required when RIFTROOM_AUTH_HTTP=enabled' },
        { key: 'RIFTROOM_MAIL_FROM', requirement: 'is required when RIFTROOM_AUTH_HTTP=enabled' },
      ]),
    );
    expect(lines).toHaveLength(1);
    expect(records()[0]).toMatchObject({
      level: 'fatal',
      event: STARTUP_EVENTS.configInvalid,
      problems: [
        { key: 'RIFTROOM_SMTP_URL', requirement: 'is required when RIFTROOM_AUTH_HTTP=enabled' },
        { key: 'RIFTROOM_MAIL_FROM', requirement: 'is required when RIFTROOM_AUTH_HTTP=enabled' },
      ],
    });
  });

  it('any other error: a fixed record — its message, stack and cause are not logged', () => {
    const { logger, lines, records } = capture();
    reportStartupFailure(logger, new Error(`connect failed: ${MARKER}`, { cause: new Error(MARKER) }));
    expect(lines).toHaveLength(1);
    expect(records()[0]).toEqual({ level: 'fatal', time: expect.any(String), service: 'riftroom-api', event: STARTUP_EVENTS.startFailed, msg: 'The API could not start' });
    expect(lines.join('')).not.toContain('SECRET-MARKER');
  });
});
