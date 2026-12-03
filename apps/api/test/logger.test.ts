import { describe, expect, it } from 'vitest';
import { createApiLogger, REDACTED } from '../src/platform/observability/logger.js';
import { PinoNestLogger } from '../src/platform/observability/nest-logger.js';

function capture() {
  const lines: string[] = [];
  const logger = createApiLogger({ write: (line: string) => void lines.push(line) });
  return { logger, lines, records: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

const MARKER = 'SECRET-MARKER-5e0d';

describe('createApiLogger', () => {
  it('writes one JSON object per line with the service, an ISO time and a text level', () => {
    const { logger, lines, records } = capture();
    logger.info({ answer: 42 }, 'hello');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.endsWith('\n')).toBe(true);
    expect(records()[0]).toEqual({ level: 'info', time: expect.any(String), service: 'riftroom-api', answer: 42, msg: 'hello' });
  });

  it('redacts known secret fields as a second line of defence (top level, nested, headers)', () => {
    const { logger, lines, records } = capture();
    logger.info({
      password: MARKER,
      token: MARKER,
      config: { secret: MARKER, apiKey: MARKER, refreshToken: MARKER },
      req: { headers: { authorization: `Bearer ${MARKER}`, cookie: `sid=${MARKER}`, 'set-cookie': MARKER, 'x-api-key': MARKER, accept: 'application/json' } },
    });
    expect(lines.join('')).not.toContain(MARKER);
    expect(records()[0]).toMatchObject({
      password: REDACTED,
      token: REDACTED,
      config: { secret: REDACTED, apiKey: REDACTED, refreshToken: REDACTED },
      req: { headers: { authorization: REDACTED, cookie: REDACTED, 'set-cookie': REDACTED, 'x-api-key': REDACTED, accept: 'application/json' } },
    });
  });
});

describe('PinoNestLogger', () => {
  it("routes Nest's messages into the same JSON logs, with Nest's context", () => {
    const { logger, records } = capture();
    const nest = new PinoNestLogger(logger);
    nest.log('Nest application successfully started', 'NestApplication');
    nest.warn('careful');
    nest.error(new Error('boom'), 'ExceptionsHandler');
    nest.debug('hidden below info');

    const [started, warning, failure, ...rest] = records();
    expect(started).toMatchObject({ level: 'info', context: 'NestApplication', msg: 'Nest application successfully started' });
    expect(warning).toMatchObject({ level: 'warn', msg: 'careful' });
    expect(failure).toMatchObject({ level: 'error', context: 'ExceptionsHandler', msg: 'boom', err: { type: 'Error', message: 'boom' } });
    expect(rest).toEqual([]);
  });
});
