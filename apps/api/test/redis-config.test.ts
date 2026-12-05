import { describe, expect, it } from 'vitest';
import { ApiConfigError, loadApiConfig } from '../src/platform/config/api-config.js';
import { loadRedisConfig } from '../src/platform/config/redis-config.js';

const SECRET = 'REDIS-PASSWORD-MARKER-2e9c';

function errorFor(env: Record<string, string | undefined>): ApiConfigError {
  try {
    loadRedisConfig(env);
  } catch (error) {
    if (error instanceof ApiConfigError) return error;
    throw error;
  }
  throw new Error('expected an ApiConfigError');
}

describe('loadRedisConfig', () => {
  it.each(['redis://127.0.0.1:6379', `redis://:${SECRET}@cache.internal:6379/0`, `rediss://default:${SECRET}@cache.internal:6380`])(
    'accepts a Redis / Valkey connection URL (%#) and returns only it, frozen',
    (url) => {
      const config = loadRedisConfig({ REDIS_URL: url, HOME: '/home/user', DATABASE_URL: 'postgresql://127.0.0.1/riftroom' });
      expect(config).toEqual({ url });
      expect(Object.isFrozen(config)).toBe(true);
    },
  );

  it.each([
    ['unset', undefined],
    ['blank', ''],
    ['another protocol', `http://:${SECRET}@127.0.0.1:6379`],
    ['not a URL', `:${SECRET}@127.0.0.1:6379`],
  ])('rejects a REDIS_URL that is %s, naming the key but never the value', (_case, value) => {
    const error = errorFor({ REDIS_URL: value });
    expect(error.problems).toEqual([{ key: 'REDIS_URL', requirement: 'must be a redis:// or rediss:// connection URL' }]);
    expect(error.message).not.toContain(SECRET);
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error)).not.toContain(SECRET);
  });

  it('is not part of the API start-up configuration: loadApiConfig neither needs nor reads REDIS_URL', () => {
    expect(loadApiConfig({})).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
    expect(loadApiConfig({ REDIS_URL: 'not a url' })).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
  });
});
