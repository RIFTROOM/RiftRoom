import type * as NestCore from '@nestjs/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Start-up order of src/main.ts: the environment is parsed before the Nest application is created.
 * NestFactory is replaced by a spy, so the test sees whether an application would have been created
 * (and on which port it would listen) without opening a socket.
 */
const nest = vi.hoisted(() => {
  const app = {
    use: vi.fn(),
    useBodyParser: vi.fn(),
    useGlobalFilters: vi.fn(),
    setGlobalPrefix: vi.fn(),
    enableShutdownHooks: vi.fn(),
    listen: vi.fn(async () => undefined),
  };
  return { app, create: vi.fn(async (): Promise<typeof app> => app) };
});

vi.mock('@nestjs/core', async (importOriginal) => ({
  ...(await importOriginal<typeof NestCore>()),
  NestFactory: { create: nest.create },
}));

// The first import loads the whole application: several seconds when every package is tested at once.
describe('API start-up (src/main.ts)', { timeout: 20_000 }, () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails fast on an invalid environment: no Nest application is created, no port is opened', async () => {
    vi.stubEnv('RIFTROOM_API_PORT', '70000');

    await expect(import('../src/main.js')).rejects.toThrow(
      expect.objectContaining({
        name: 'ApiConfigError',
        message: 'Invalid API configuration:\n  - RIFTROOM_API_PORT: must be an integer from 1 to 65535',
      }),
    );
    expect(nest.create).not.toHaveBeenCalled();
    expect(nest.app.listen).not.toHaveBeenCalled();
  });

  it('with a valid environment creates the application and listens on the configured port, under /api', async () => {
    vi.stubEnv('RIFTROOM_API_PORT', '4321');
    vi.stubEnv('PORT', '5173');

    await import('../src/main.js');

    await vi.waitFor(() => expect(nest.app.listen).toHaveBeenCalledWith(4321));
    expect(nest.create).toHaveBeenCalledTimes(1);
    expect(nest.app.setGlobalPrefix).toHaveBeenCalledWith('api');
    // Structured logging (Stage 5.1b): Nest's own messages through Pino, plus the request middleware.
    expect(nest.create).toHaveBeenCalledWith(expect.anything(), { logger: expect.objectContaining({ log: expect.any(Function) }), abortOnError: false });
    expect(nest.app.use).toHaveBeenCalledWith(expect.any(Function));
    // platform/http (Stage 5.4): body limits and the global error filter.
    expect(nest.app.useBodyParser).toHaveBeenCalledWith('json', { limit: '1mb' });
    expect(nest.app.useGlobalFilters).toHaveBeenCalledTimes(1);
  });

  it('fails fast on an invalid RIFTROOM_ALLOWED_ORIGINS, before any application exists', async () => {
    vi.stubEnv('RIFTROOM_ALLOWED_ORIGINS', 'https://riftroom.example/path');

    await expect(import('../src/main.js')).rejects.toThrow(expect.objectContaining({ name: 'ApiConfigError' }));
    expect(nest.create).not.toHaveBeenCalled();
  });

  it('a configuration error while the application is created (an activated module) exits with 1, no port opened', async () => {
    vi.stubEnv('RIFTROOM_AUTH_HTTP', 'enabled');
    const { ApiConfigError } = await import('../src/platform/config/api-config.js');
    nest.create.mockRejectedValueOnce(new ApiConfigError([{ key: 'RIFTROOM_SMTP_URL', requirement: 'is required' }]));
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    try {
      await import('../src/main.js');
      await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(1));
      expect(nest.app.listen).not.toHaveBeenCalled();
    } finally {
      exit.mockRestore();
    }
  });

  it('without RIFTROOM_API_PORT listens on the default 3000', async () => {
    vi.stubEnv('RIFTROOM_API_PORT', undefined);

    await import('../src/main.js');

    await vi.waitFor(() => expect(nest.app.listen).toHaveBeenCalledWith(3000));
  });
});
