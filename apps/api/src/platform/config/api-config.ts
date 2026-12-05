import { z } from 'zod';

export const DEFAULT_API_PORT = 3000;

const PORT_REQUIREMENT = 'must be an integer from 1 to 65535';
const AUTH_HTTP_PRODUCTION_REQUIREMENT = 'must be disabled in production until verified credential ownership is supported';
const AUTH_HTTP_REQUIREMENT = 'must be enabled or disabled';
const ORIGINS_REQUIREMENT =
  'must be a comma-separated list of origins such as https://riftroom.example or http://localhost:5173 (http or https, no path)';

/** One exact origin: scheme, host and optional port — what browsers send in the Origin header. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
  } catch {
    return false;
  }
}

/** An unset or blank variable means "use the default", as before (`RIFTROOM_API_PORT=` in a .env file). */
const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

/**
 * Every environment variable the API reads, and nothing else: unknown keys (the rest of `process.env`)
 * are dropped, never inspected.
 *
 * - `RIFTROOM_API_PORT` — the port the API listens on (default 3000). The generic `PORT` is deliberately
 *   **not** read: IDEs, preview tools and hosting set it for *another* process (e.g. the Vite dev server),
 *   and following it made NestJS and Vite race for the same port in `npm run dev`.
 * - `RIFTROOM_ALLOWED_ORIGINS` — the strict Origin allowlist for state-changing requests (SECURITY §4),
 *   comma-separated exact origins. Unset means none: a state-changing request then passes only without
 *   an Origin header and with `Sec-Fetch-Site: same-origin`.
 * - `RIFTROOM_AUTH_HTTP` — `enabled` turns on the auth endpoints for local testing (Stage 6.3–6.4),
 *   which activate PostgreSQL, Redis and mail and so require DATABASE_URL, REDIS_URL and the mail settings
 *   (platform/config/mail-config.ts). Default `disabled`: the API, /api/health and the demo start with none of them.
 */
export const ApiEnvSchema = z.object({
  RIFTROOM_API_PORT: z.preprocess(
    blankToUndefined,
    z.coerce
      .number({ error: PORT_REQUIREMENT })
      .int({ error: PORT_REQUIREMENT })
      .min(1, { error: PORT_REQUIREMENT })
      .max(65_535, { error: PORT_REQUIREMENT })
      .default(DEFAULT_API_PORT),
  ),
  RIFTROOM_ALLOWED_ORIGINS: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((value) => value.split(',').map((origin) => origin.trim()))
      .pipe(z.array(z.string().refine(isOrigin, { error: ORIGINS_REQUIREMENT })))
      .optional()
      .transform((origins) => origins ?? []),
  ),
  NODE_ENV: z.string().optional(),
  RIFTROOM_AUTH_HTTP: z.preprocess(blankToUndefined, z.enum(['enabled', 'disabled'], { error: AUTH_HTTP_REQUIREMENT }).default('disabled')),
});

/** Typed, validated API configuration. Read once at start-up, before the Nest application exists. */
export interface ApiConfig {
  readonly port: number;
  /** Exact origins allowed to send state-changing requests (platform/http Origin guard). */
  readonly allowedOrigins: readonly string[];
  /** RIFTROOM_AUTH_HTTP=enabled: the auth endpoints and the stores they need are activated. */
  readonly authHttp: boolean;
}

/**
 * Invalid configuration. The message names each key and its requirement — never the value or the
 * environment, which may hold secrets once Stage 5 adds them.
 */
export class ApiConfigError extends Error {
  override readonly name = 'ApiConfigError';

  constructor(readonly problems: readonly { readonly key: string; readonly requirement: string }[]) {
    super(`Invalid API configuration:\n${problems.map(({ key, requirement }) => `  - ${key}: ${requirement}`).join('\n')}`);
  }
}

export function loadApiConfig(env: Readonly<Record<string, string | undefined>>): ApiConfig {
  const result = ApiEnvSchema.safeParse(env);
  if (!result.success) {
    // Only the path and our own requirement text leave this function: the Zod error itself is not
    // attached as `cause`, so no input value can reach a log through it.
    // Only the variable name: an issue inside RIFTROOM_ALLOWED_ORIGINS has the list index in its path.
    const problems = result.error.issues.map((issue) => ({ key: String(issue.path[0]), requirement: issue.message }));
    throw new ApiConfigError([...new Map(problems.map((problem) => [problem.key, problem])).values()]);
  }
  if (result.data.RIFTROOM_AUTH_HTTP === 'enabled' && result.data.NODE_ENV === 'production') {
    throw new ApiConfigError([{ key: 'RIFTROOM_AUTH_HTTP', requirement: AUTH_HTTP_PRODUCTION_REQUIREMENT }]);
  }
  return Object.freeze({
    port: result.data.RIFTROOM_API_PORT,
    allowedOrigins: Object.freeze([...new Set(result.data.RIFTROOM_ALLOWED_ORIGINS)]),
    authHttp: result.data.RIFTROOM_AUTH_HTTP === 'enabled',
  });
}
