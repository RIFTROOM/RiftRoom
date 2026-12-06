import type { AuthApiPort, AuthSignalsPort } from './application/ports/auth-api.port';
import type { AuthModuleApi } from './application/auth-api';
import { createAuthStore } from './application/state/auth-store';
import { createAuthUseCases, type AuthTimers } from './application/use-cases/auth-use-cases';

export interface AuthModuleDeps {
  readonly api: AuthApiPort;
  readonly now?: () => Date;
  readonly timers?: AuthTimers;
  /** Other tabs / the tab coming back → read the session again (an account; the composition root wires it). */
  readonly signals?: AuthSignalsPort;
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
export function createAuthModule({ api, now, timers, signals }: AuthModuleDeps): AuthModule {
  const store = createAuthStore();
  const { dispose, ...useCases } = createAuthUseCases({ api, store, now, timers, signals });
  void useCases.restoreSession();
  return { store, useCases, dispose };
}
