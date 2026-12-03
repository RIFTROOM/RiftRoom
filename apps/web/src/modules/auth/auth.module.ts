import type { AuthApiPort } from './application/ports/auth-api.port';
import type { AuthModuleApi } from './application/auth-api';
import { createAuthStore } from './application/state/auth-store';
import { createAuthUseCases, type AuthTimers } from './application/use-cases/auth-use-cases';

export interface AuthModuleDeps {
  readonly api: AuthApiPort;
  readonly now?: () => Date;
  readonly timers?: AuthTimers;
}

export interface AuthModule extends AuthModuleApi {
  /** Cancels the running operation, stops the expiry timer, drops late results. Idempotent. */
  dispose(): void;
}

/**
 * Factory of the Auth module — called once by the composition root (rule F3b), outside React. It
 * receives its adapter as a port and starts restoring the previous session right away, so the
 * session is known (or the app settles as a guest) before the first screen needs it.
 */
export function createAuthModule({ api, now, timers }: AuthModuleDeps): AuthModule {
  const store = createAuthStore();
  const { dispose, ...useCases } = createAuthUseCases({ api, store, now, timers });
  void useCases.restoreSession();
  return { store, useCases, dispose };
}
