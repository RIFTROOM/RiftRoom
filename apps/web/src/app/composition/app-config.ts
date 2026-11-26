import type { FetchLike } from '../../platform/http/http-client';

export interface AppConfig {
  /** Base URL of the API; empty string means same origin (`/api/...`, proxied by Vite in dev). */
  apiBaseUrl: string;
  /** Replaces the network (tests, in-memory runs). */
  fetch?: FetchLike;
}

/** Build-time configuration (Vite env). No secrets: everything here ends up in the bundle. */
export function readAppConfig(env: { VITE_API_BASE_URL?: string | undefined }): AppConfig {
  return { apiBaseUrl: env.VITE_API_BASE_URL ?? '' };
}
