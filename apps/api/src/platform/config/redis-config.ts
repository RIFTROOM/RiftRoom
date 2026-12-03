import { z } from 'zod';
import { ApiConfigError } from './api-config.js';

const URL_REQUIREMENT = 'must be a redis:// or rediss:// connection URL';

/**
 * The Redis part of the environment. Like DATABASE_URL, separate from `ApiEnvSchema`: `loadApiConfig()`
 * (the API start-up and `/api/health`) does not read or require REDIS_URL. Only RedisModule, when it is
 * activated, calls `loadRedisConfig()`. The URL works with Redis and with Valkey alike (decision A-5 is
 * still open).
 */
export const RedisEnvSchema = z.object({
  REDIS_URL: z.url({ protocol: /^rediss?$/, error: URL_REQUIREMENT }),
});

export interface RedisConfig {
  /** Secret: may hold a password. Never log it or put it into an error message. */
  readonly url: string;
}

export function loadRedisConfig(env: Readonly<Record<string, string | undefined>>): RedisConfig {
  const result = RedisEnvSchema.safeParse(env);
  if (!result.success) {
    // Only the key and our own requirement text, never the value or the Zod error (as in loadApiConfig).
    throw new ApiConfigError([{ key: 'REDIS_URL', requirement: URL_REQUIREMENT }]);
  }
  return Object.freeze({ url: result.data.REDIS_URL });
}
