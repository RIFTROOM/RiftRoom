import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AuthModuleApi } from '../application/auth-api';
import { AuthContext } from './context';
import { copy, noticeText } from './copy';

/** Hands the Auth module instance (created by the composition root) to its views. Creates nothing. */
export function AuthProvider({ value, children }: { value: AuthModuleApi; children: ReactNode }) {
  return (
    <AuthContext value={value}>
      <AuthAnnouncer auth={value} />
      {children}
    </AuthContext>
  );
}

/**
 * Says session changes out loud, wherever the user is: signed in, signed out, the session expired or
 * could not be restored. One polite live region for the whole app, always in the DOM.
 */
function AuthAnnouncer({ auth }: { auth: AuthModuleApi }) {
  const [message, setMessage] = useState('');
  const previous = useRef(auth.store.getState());
  useEffect(() => {
    // A notice from before this region existed (the stored session was restored — and refused — while
    // the app was starting): a live region announces changes only, so it is said once it is in the DOM.
    const current = auth.store.getState();
    previous.current = current;
    const early = current.notice;
    const timer = early === null ? undefined : setTimeout(() => setMessage(noticeText[early]), 0);
    const unsubscribe = auth.store.subscribe((state) => {
      const before = previous.current;
      previous.current = state;
      if (state.status === 'authenticated' && before.status !== 'authenticated' && before.status !== 'restoring' && state.session) {
        setMessage(copy.signedIn(state.session.user.displayName));
      } else if (state.notice !== null && state.notice !== before.notice) {
        setMessage(noticeText[state.notice]);
      }
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [auth]);
  return (
    <output aria-live="polite" aria-atomic="true" className="sr-only" data-testid="auth-announcer">
      {message}
    </output>
  );
}
