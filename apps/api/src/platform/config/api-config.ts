import { z } from 'zod';

export const DEFAULT_API_PORT = 3000;

const PORT_REQUIREMENT = 'must be an integer from 1 to 65535';

/** An unset or blank variable means "use the default", as before (`RIFTROOM_API_PORT=` in a .env file). */
const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() === '' ? undefined : value);

/**
 * Every environment variable the API reads, and nothing else: unknown keys (the rest of `process.env`)
 * are dropped, never inspected.
 *
 * - `RIFTROOM_API_PORT` — the port the API listens on (default 3000). The generic `PORT` is deliberately
 *   **not** read: IDEs, preview tools and hosting set it for *another* process (e.g. the Vite dev server),
 *   and following it made NestJS and Vite race for the same port in `npm run dev`.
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
});

/** Typed, validated API configuration. Read once at start-up, before the Nest application exists. */
export interface ApiConfig {
  readonly port: number;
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
    const problems = result.error.issues.map((issue) => ({ key: issue.path.join('.'), requirement: issue.message }));
    throw new ApiConfigError([...new Map(problems.map((problem) => [problem.key, problem])).values()]);
  }
  return Object.freeze({ port: result.data.RIFTROOM_API_PORT });
}
