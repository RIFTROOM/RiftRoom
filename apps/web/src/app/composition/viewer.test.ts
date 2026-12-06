import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';
import type { AuthSession, AuthState } from '../../modules/auth';
import { createViewerFromAuth, GUEST_VIEWER } from './viewer';

const session = (displayName: string, email = 'olena@example.com') =>
  ({ kind: 'demo', startedAt: '', expiresAt: '', user: { id: 'u1', handle: email.split('@')[0], displayName, email, initials: 'О', emailVerified: true } }) as unknown as AuthSession;

function authStore() {
  return createStore<AuthState>(() => ({ status: 'guest', session: null, operation: null, verification: null, passwordReset: null, lastEmail: null, notice: null }));
}

describe('createViewerFromAuth (Social ↔ Auth through a port, rule F2)', () => {
  it('the guest without a session; the signed-in profile with one — the same object until it changes', () => {
    const store = authStore();
    const viewer = createViewerFromAuth({ store });
    expect(viewer.current()).toBe(GUEST_VIEWER);
    store.setState({ status: 'authenticated', session: session('Олена Коваль') });
    const signedIn = viewer.current();
    expect(signedIn).toEqual({ name: 'Олена Коваль', handle: '@olena' });
    expect(viewer.current()).toBe(signedIn);
    store.setState({ status: 'guest', session: null });
    expect(viewer.current()).toBe(GUEST_VIEWER);
  });

  it('notifies only when the user changes, and unsubscribes', () => {
    const store = authStore();
    const viewer = createViewerFromAuth({ store });
    const listener = vi.fn();
    const unsubscribe = viewer.subscribe(listener);
    store.setState({ operation: 'login' });
    expect(listener).not.toHaveBeenCalled();
    store.setState({ session: session('Олена') });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.setState({ session: null });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
