import type { AuthStore } from './state/auth-store';
import type { AuthUseCases } from './use-cases/auth-use-cases';

/** What the rest of the app (presentation, providers, the composition root's bridges) may use from Auth. */
export interface AuthModuleApi {
  readonly store: AuthStore;
  readonly useCases: Omit<AuthUseCases, 'dispose'>;
}
