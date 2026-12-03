import { createContext, use } from 'react';
import { useStore } from 'zustand';
import type { AuthModuleApi } from '../application/auth-api';
import type { AuthState } from '../application/state/auth-store';
import type { AuthSession, AuthStatus } from '../domain/session';

export const AuthContext = createContext<AuthModuleApi | null>(null);

export function useAuthModule(): AuthModuleApi {
  const value = use(AuthContext);
  if (!value) throw new Error('RIFTROOM: Auth is used outside <AuthProvider>.');
  return value;
}

/** A slice of the Auth store; re-renders only when that slice changes. */
export function useAuthState<T>(selector: (state: AuthState) => T): T {
  return useStore(useAuthModule().store, selector);
}

/** Who is signed in — the one source of truth for every view (sidebar, account, composer…). */
export function useAuthSession(): { readonly status: AuthStatus; readonly session: AuthSession | null } {
  const status = useAuthState((state) => state.status);
  const session = useAuthState((state) => state.session);
  return { status, session };
}
