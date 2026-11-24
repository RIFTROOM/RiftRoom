import { HealthResponseSchema, type HealthResponse } from '@riftroom/contracts';
import { createHttpClient, type FetchLike } from '../../platform/http/http-client';

export interface AppConfig {
  /** Base URL of the API; empty string means same origin (`/api/...`). */
  apiBaseUrl: string;
  fetch?: FetchLike;
}

export interface AppServices {
  checkApiHealth: () => Promise<HealthResponse>;
}

/**
 * Composition root of the web app. Platform singletons and (later) modules are wired here
 * and nowhere else; modules never import this file (rule F3).
 */
export function createApp(config: AppConfig): AppServices {
  const http = createHttpClient({ baseUrl: config.apiBaseUrl, fetch: config.fetch });

  return {
    checkApiHealth: () => http.getJson('/api/health', HealthResponseSchema),
  };
}
