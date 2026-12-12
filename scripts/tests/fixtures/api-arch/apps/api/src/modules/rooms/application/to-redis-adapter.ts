// VIOLATION api-redis-client-only-in-platform-or-adapters (B7) and api-application-npm-allowlist (L5): a use case never sees the adapter.
import { createAdapter } from '@socket.io/redis-adapter';
export const adapter = createAdapter;
