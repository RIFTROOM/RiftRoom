import { describe, expect, it } from 'vitest';
import type { AuthSession } from '../../modules/auth';
import { toWorkspaceAccount } from './account';

const session = { kind: 'demo', startedAt: '', expiresAt: '', user: { id: 'u1', displayName: 'Олена Коваль', email: 'olena@example.com', initials: 'ОК', emailVerified: true } } as unknown as AuthSession;

describe('toWorkspaceAccount (the sidebar profile from Auth)', () => {
  it('restoring: an empty block of the same shape (no Guest flash)', () => {
    expect(toWorkspaceAccount('restoring', null)).toMatchObject({ name: '', initials: '' });
  });

  it('a guest is offered sign-in that comes back to the open page', () => {
    expect(toWorkspaceAccount('guest', null)).toEqual({ name: 'Гість', initials: 'Г', label: 'Увійти', caption: 'Увійти', href: '/login', returnHere: true });
  });

  it('a demo session: avatar initials, name, demo status, the account page', () => {
    expect(toWorkspaceAccount('authenticated', session)).toEqual({
      name: 'Олена Коваль',
      initials: 'ОК',
      label: 'Профіль: Олена Коваль, Деморежим',
      caption: 'Деморежим',
      href: '/account',
    });
  });
});
