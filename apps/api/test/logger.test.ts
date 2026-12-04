import { describe, expect, it } from 'vitest';
import { createApiLogger, REDACTED } from '../src/platform/observability/logger.js';
import { PinoNestLogger } from '../src/platform/observability/nest-logger.js';

function capture() {
  const lines: string[] = [];
  const logger = createApiLogger({ write: (line: string) => void lines.push(line) });
  return { logger, lines, records: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>) };
}

const MARKER = 'SECRET-MARKER-5e0d';

function nestLogger() {
  const captured = capture();
  return { ...captured, nest: new PinoNestLogger(captured.logger) };
}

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

describe('PinoNestLogger (no free-form Nest input reaches the logs)', () => {
  const SECRET = 'NEST-SECRET-9d2c';

  it('keeps the two allowed start-up messages, by exact context and text, with nothing else', () => {
    const { nest, lines, records } = nestLogger();
    nest.log('Starting Nest application...', { password: SECRET }, 'NestFactory');
    nest.log('Nest application successfully started', 'NestApplication');

    expect(lines.join('')).not.toContain(SECRET);
    expect(records()).toEqual([
      { level: 'info', time: expect.any(String), service: 'riftroom-api', event: 'nest.starting', context: 'NestFactory', msg: 'Starting Nest application...' },
      { level: 'info', time: expect.any(String), service: 'riftroom-api', event: 'nest.started', context: 'NestApplication', msg: 'Nest application successfully started' },
    ]);
  });

  it('drops every other informational message: prefixes, wrong context, secrets in text, objects', () => {
    const { nest, lines } = nestLogger();
    nest.log(`Nest application successfully started ${SECRET}`, 'NestApplication');
    nest.log('Nest application successfully started', 'SomeService');
    nest.log('Nest application successfully started');
    nest.log('Mapped {/api/health, GET} route', 'RouterExplorer');
    nest.log(`connecting to postgres://user:${SECRET}@db`, 'InstanceLoader');
    nest.log({ token: SECRET, nested: { apiKey: SECRET } }, 'NestFactory');
    nest.debug(`debug ${SECRET}`, 'NestFactory');
    nest.verbose(`verbose ${SECRET}`, 'NestFactory');
    expect(lines).toEqual([]);
  });

  it('an error keeps a safe record — fixed event, level and known context — and no message, stack, cause or arguments', () => {
    const { nest, lines, records } = nestLogger();
    const error = new Error(`failed with password=${SECRET}`, { cause: new Error(`cause ${SECRET}`) });
    Object.assign(error, { config: { token: SECRET } });
    nest.error(error, `Error: ${SECRET}\n    at handler (secret.ts:1:1)`, { headers: { authorization: `Bearer ${SECRET}` } }, 'ExceptionsHandler');
    nest.error(`plain text ${SECRET}`, error.stack, 'ExceptionsHandler');
    nest.error(error);

    const output = lines.join('');
    expect(output).not.toContain(SECRET);
    for (const field of ['"err"', '"stack"', '"cause"', '"config"', '"headers"']) expect(output).not.toContain(field);
    const safe = { level: 'error', time: expect.any(String), service: 'riftroom-api', event: 'nest.error', msg: 'Nest reported an error' };
    expect(records()).toEqual([
      { ...safe, context: 'ExceptionsHandler' },
      { ...safe, context: 'ExceptionsHandler' },
      safe,
    ]);
  });

  it('warnings and fatal errors are fixed records too; an unknown or secret context is not kept', () => {
    const { nest, lines, records } = nestLogger();
    nest.warn(`deprecated ${SECRET}`, { apiKey: SECRET }, `Context ${SECRET}`);
    nest.fatal(new Error(SECRET), 'NestApplication');

    expect(lines.join('')).not.toContain(SECRET);
    expect(records()).toEqual([
      { level: 'warn', time: expect.any(String), service: 'riftroom-api', event: 'nest.warning', msg: 'Nest reported a warning' },
      { level: 'fatal', time: expect.any(String), service: 'riftroom-api', event: 'nest.fatal', context: 'NestApplication', msg: 'Nest reported a fatal error' },
    ]);
  });
});
