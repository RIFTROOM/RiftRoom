import { z } from 'zod';
import { ApiConfigError } from './api-config.js';

const URL_REQUIREMENT = 'must be a postgres:// or postgresql:// connection URL';

/**
 * The database part of the environment. Deliberately separate from `ApiEnvSchema`: `loadApiConfig()` (and
 * so the API start-up and `/api/health`) does not read or require DATABASE_URL. Only code that actually
 * opens a database connection calls `loadDatabaseConfig()`.
 */
export const DatabaseEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: URL_REQUIREMENT }),
});

export interface DatabaseConfig {
  /** Secret: holds the password. Never log it or put it into an error message. */
  readonly connectionString: string;
}

export function loadDatabaseConfig(env: Readonly<Record<string, string | undefined>>): DatabaseConfig {
  const result = DatabaseEnvSchema.safeParse(env);
  if (!result.success) {
    // As in loadApiConfig: only the key and our own requirement text, never the value or the Zod error.
    throw new ApiConfigError([{ key: 'DATABASE_URL', requirement: URL_REQUIREMENT }]);
  }
  return Object.freeze({ connectionString: result.data.DATABASE_URL });
}
