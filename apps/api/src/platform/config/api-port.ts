export const DEFAULT_API_PORT = 3000;

/**
 * Port the API listens on. Only RIFTROOM_API_PORT is read: the generic PORT is often set by IDEs,
 * preview tools or hosting for *another* process (e.g. the Vite dev server), and following it made
 * NestJS and Vite race for the same port in `npm run dev`.
 */
export function resolveApiPort(env: Readonly<Record<string, string | undefined>>): number {
  const raw = env.RIFTROOM_API_PORT?.trim();
  if (!raw) return DEFAULT_API_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`RIFTROOM_API_PORT must be an integer between 1 and 65535, got "${raw}"`);
  }
  return port;
}
