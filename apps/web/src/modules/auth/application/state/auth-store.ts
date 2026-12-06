import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Email } from '../../domain/credentials';
import type { AuthNotice } from '../../domain/errors';
import type { AuthSession, AuthStatus } from '../../domain/session';
import type { CodeDelivery } from '../ports/auth-api.port';

/** The Auth operation in flight — one at a time (forms are disabled meanwhile). `verify` also confirms an e-mail link. */
export type AuthOperation = 'restore' | 'login' | 'demo' | 'register' | 'verify' | 'resend' | 'reset-request' | 'reset' | 'logout';

/** A registration waiting for its confirmation (in memory only: a reload starts it again). */
export interface PendingVerification {
  readonly email: Email;
  readonly displayName: string;
  readonly delivery: CodeDelivery;
}

/** A password reset waiting for its code or link (in memory only). */
export interface PendingPasswordReset {
  readonly email: Email;
  readonly delivery: CodeDelivery;
}

/**
 * The ONE source of truth about who is signed in (zustand/vanilla, outside React — rule L4). The
 * sidebar, the account page, the Auth screens and the Feed composer all read it; nobody keeps a copy.
 * Holds no password and no credential, ever.
 */
export interface AuthState {
  readonly status: AuthStatus;
  readonly session: AuthSession | null;
  readonly operation: AuthOperation | null;
  readonly verification: PendingVerification | null;
  readonly passwordReset: PendingPasswordReset | null;
  /** The address to prefill (sign-in after a reset, the verification mail after an unverified sign-in) — memory only, never the URL or storage. */
  readonly lastEmail: Email | null;
  /** Something to tell the user once (an expired session, signed out…); cleared when shown. */
  readonly notice: AuthNotice | null;
}

export type AuthStore = StoreApi<AuthState>;

export const INITIAL_AUTH_STATE: AuthState = {
  status: 'restoring',
  session: null,
  operation: null,
  verification: null,
  passwordReset: null,
  lastEmail: null,
  notice: null,
};

export function createAuthStore(): AuthStore {
  return createStore<AuthState>(() => INITIAL_AUTH_STATE);
}
