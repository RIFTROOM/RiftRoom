import { describe, expect, it } from 'vitest';
import { ApiConfigError, DEFAULT_API_PORT, loadApiConfig } from '../src/platform/config/api-config.js';

function errorFor(env: Record<string, string | undefined>): ApiConfigError {
  try {
    loadApiConfig(env);
  } catch (error) {
    if (error instanceof ApiConfigError) return error;
    throw error;
  }
  throw new Error('expected an ApiConfigError');
}

describe('loadApiConfig', () => {
  it('reads a valid RIFTROOM_API_PORT as a number', () => {
    expect(loadApiConfig({ RIFTROOM_API_PORT: '4000' })).toEqual({ port: 4000, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ RIFTROOM_API_PORT: ' 4000 ' })).toEqual({ port: 4000, allowedOrigins: [], authHttp: false });
  });

  it.each(['1', '65535'])('accepts the boundary %s', (value) => {
    expect(loadApiConfig({ RIFTROOM_API_PORT: value }).port).toBe(Number(value));
  });

  it('defaults to 3000 when the variable is unset or blank', () => {
    expect(DEFAULT_API_PORT).toBe(3000);
    expect(loadApiConfig({})).toEqual({ port: DEFAULT_API_PORT, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ RIFTROOM_API_PORT: '' })).toEqual({ port: DEFAULT_API_PORT, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ RIFTROOM_API_PORT: '   ' })).toEqual({ port: DEFAULT_API_PORT, allowedOrigins: [], authHttp: false });
  });

  it('ignores the generic PORT used by other processes (e.g. the Vite dev server)', () => {
    expect(loadApiConfig({ PORT: '5173' })).toEqual({ port: DEFAULT_API_PORT, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ RIFTROOM_API_PORT: '4000', PORT: '5173' })).toEqual({ port: 4000, allowedOrigins: [], authHttp: false });
  });

  it('returns only the typed configuration, frozen, with no other environment keys', () => {
    const config = loadApiConfig({ RIFTROOM_API_PORT: '4000', HOME: '/home/user', SECRET_TOKEN: 'x' });
    expect(Object.keys(config)).toEqual(['port', 'allowedOrigins', 'authHttp']);
    expect(Object.isFrozen(config)).toBe(true);
  });

  it.each([
    ['not a number', 'abc'],
    ['zero', '0'],
    ['negative', '-1'],
    ['above the range', '65536'],
    ['far above the range', '99999999'],
    ['fractional', '3000.5'],
    ['infinite', 'Infinity'],
  ])('rejects a value that is %s', (_case, value) => {
    const error = errorFor({ RIFTROOM_API_PORT: value });
    expect(error.problems).toEqual([{ key: 'RIFTROOM_API_PORT', requirement: 'must be an integer from 1 to 65535' }]);
    expect(error.message).toBe('Invalid API configuration:\n  - RIFTROOM_API_PORT: must be an integer from 1 to 65535');
  });

  it('names the key and the requirement, never the value or the rest of the environment', () => {
    const error = errorFor({ RIFTROOM_API_PORT: 'p4ss-w0rd-like-value', SECRET_TOKEN: 'top-secret' });
    const printed = `${error.message}\n${error.stack ?? ''}\n${JSON.stringify(error)}`;
    expect(printed).toContain('RIFTROOM_API_PORT');
    expect(printed).not.toContain('p4ss-w0rd-like-value');
    expect(printed).not.toContain('SECRET_TOKEN');
    expect(printed).not.toContain('top-secret');
    expect(error.cause).toBeUndefined();
  });

  it('reads RIFTROOM_ALLOWED_ORIGINS as exact origins, trimmed and de-duplicated; unset or blank means none', () => {
    expect(loadApiConfig({ RIFTROOM_ALLOWED_ORIGINS: 'https://riftroom.example, http://localhost:5173,https://riftroom.example' }).allowedOrigins).toEqual([
      'https://riftroom.example',
      'http://localhost:5173',
    ]);
    expect(loadApiConfig({}).allowedOrigins).toEqual([]);
    expect(loadApiConfig({ RIFTROOM_ALLOWED_ORIGINS: '  ' }).allowedOrigins).toEqual([]);
    expect(Object.isFrozen(loadApiConfig({ RIFTROOM_ALLOWED_ORIGINS: 'http://localhost:5173' }).allowedOrigins)).toBe(true);
  });

  it.each([
    ['a path', 'https://riftroom.example/app'],
    ['a trailing slash', 'https://riftroom.example/'],
    ['another scheme', 'ftp://riftroom.example'],
    ['a wildcard', '*'],
    ['null', 'null'],
    ['an empty entry', 'https://riftroom.example,,http://localhost:5173'],
    ['credentials', 'https://user:p4ss@riftroom.example'],
  ])('rejects RIFTROOM_ALLOWED_ORIGINS with %s, naming the key but not the value', (_case, value) => {
    const error = errorFor({ RIFTROOM_ALLOWED_ORIGINS: value });
    expect(error.problems).toEqual([
      {
        key: 'RIFTROOM_ALLOWED_ORIGINS',
        requirement: 'must be a comma-separated list of origins such as https://riftroom.example or http://localhost:5173 (http or https, no path)',
      },
    ]);
    expect(`${error.message}\n${JSON.stringify(error)}`).not.toContain('p4ss');
  });
});

describe('RIFTROOM_AUTH_HTTP — the opt-in of the auth endpoints', () => {
  it('refuses production exposure while verified credential ownership is pending', () => {
    expect(loadApiConfig({ NODE_ENV: 'production' }).authHttp).toBe(false);
    expect(() => loadApiConfig({ NODE_ENV: 'production', RIFTROOM_AUTH_HTTP: 'enabled' })).toThrow(
      /RIFTROOM_AUTH_HTTP: must be disabled in production/,
    );
  });

  it('is disabled unless set to `enabled`; blank means the default', () => {
    expect(loadApiConfig({}).authHttp).toBe(false);
    expect(loadApiConfig({ RIFTROOM_AUTH_HTTP: '' }).authHttp).toBe(false);
    expect(loadApiConfig({ RIFTROOM_AUTH_HTTP: 'disabled' }).authHttp).toBe(false);
    expect(loadApiConfig({ RIFTROOM_AUTH_HTTP: 'enabled' }).authHttp).toBe(true);
  });

  it('refuses anything else, naming only the key', () => {
    for (const value of ['true', '1', 'ENABLED', 'yes']) {
      expect(() => loadApiConfig({ RIFTROOM_AUTH_HTTP: value })).toThrow(
        expect.objectContaining({ name: 'ApiConfigError', message: 'Invalid API configuration:\n  - RIFTROOM_AUTH_HTTP: must be enabled or disabled' }),
      );
    }
  });
});
