import { describe, expect, it } from 'vitest';
import { ApiConfigError, loadApiConfig } from '../src/platform/config/api-config.js';
import { loadDatabaseConfig } from '../src/platform/config/database-config.js';

const SECRET = 'DB-PASSWORD-MARKER-41b7';

function errorFor(env: Record<string, string | undefined>): ApiConfigError {
  try {
    loadDatabaseConfig(env);
  } catch (error) {
    if (error instanceof ApiConfigError) return error;
    throw error;
  }
  throw new Error('expected an ApiConfigError');
}

describe('loadDatabaseConfig', () => {
  it.each([`postgresql://riftroom:${SECRET}@127.0.0.1:5432/riftroom`, `postgres://riftroom:${SECRET}@db.internal/riftroom?sslmode=require`])(
    'accepts a PostgreSQL connection URL (%#) and returns only it, frozen',
    (url) => {
      const config = loadDatabaseConfig({ DATABASE_URL: url, HOME: '/home/user', REDIS_URL: 'redis://127.0.0.1:6379' });
      expect(config).toEqual({ connectionString: url });
      expect(Object.isFrozen(config)).toBe(true);
    },
  );

  it.each([
    ['unset', undefined],
    ['blank', ''],
    ['another database', `mysql://riftroom:${SECRET}@127.0.0.1:3306/riftroom`],
    ['not a URL', `riftroom:${SECRET}@127.0.0.1/riftroom`],
  ])('rejects a DATABASE_URL that is %s, naming the key but never the value', (_case, value) => {
    const error = errorFor({ DATABASE_URL: value });
    expect(error.problems).toEqual([{ key: 'DATABASE_URL', requirement: 'must be a postgres:// or postgresql:// connection URL' }]);
    expect(error.message).not.toContain(SECRET);
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain(SECRET);
  });
});

describe('the API start-up configuration stays independent of the database', () => {
  it('loadApiConfig neither requires nor returns DATABASE_URL', () => {
    expect(loadApiConfig({})).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ DATABASE_URL: `postgresql://riftroom:${SECRET}@127.0.0.1/riftroom` })).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ DATABASE_URL: 'not a url' })).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
  });
});
