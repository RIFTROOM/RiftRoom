// Public API of the Auth module (PROJECT_STRUCTURE §2.1). The factory (auth.module.ts) and the demo
// adapter (infrastructure/demo) are wired by the composition root alone (rules F3b, F9).
export type { Email } from './domain/credentials';
export type { AuthErrorCode, AuthNotice } from './domain/errors';
export type { FieldErrors, FieldName } from './domain/forms';
export type { AuthSession, AuthStatus, AuthUser, SessionKind, UserId } from './domain/session';
export { sanitizeReturnTo, withReturnTo } from './domain/return-to';
export type {
  AuthApiPort,
  AuthCallOptions,
  AuthSignalsPort,
  CodeDelivery,
  RestoredSession,
  SessionListing,
  SessionListItem,
  SignedIn,
} from './application/ports/auth-api.port';
export type { AuthModuleApi } from './application/auth-api';
export type { AuthOperation, AuthState } from './application/state/auth-store';
export type { AuthOutcome } from './application/use-cases/auth-use-cases';
export { AuthProvider } from './presentation/AuthProvider';
export { useAuthSession } from './presentation/context';

/** The Auth screens are one lazy chunk: the Workspace never loads them, and they never load the Workspace. */
export const loadAuthScreens = () => import('./presentation/screens');
