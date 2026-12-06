import type { AuthSession, AuthStatus } from '../../modules/auth';
import type { WorkspaceAccount } from '../../modules/workspace';

const DEMO_CAPTION = 'Деморежим';

/** While the session is being restored: the same block, quietly empty (no Guest flash, no layout shift). */
const RESTORING: WorkspaceAccount = { name: '', initials: '', label: 'Перевіряємо сесію', href: '/login', returnHere: true };

/** An account session waiting for its e-mail (the server said so): the way to the letter and sign-out. */
const UNVERIFIED: WorkspaceAccount = { name: 'Email не підтверджено', initials: '!', label: 'Підтвердіть email', caption: 'Підтвердіть email', href: '/verify' };

/** The session could not be read (503 / offline): not a guest — the account page offers a retry. */
const UNAVAILABLE: WorkspaceAccount = { name: 'Сесію не перевірено', initials: '?', label: 'Сервер недоступний: сесію не перевірено', caption: 'Спробувати ще раз', href: '/account' };

/** No session: the profile is the way to sign in, and back to the open page afterwards. */
const GUEST: WorkspaceAccount = { name: 'Гість', initials: 'Г', label: 'Увійти', caption: 'Увійти', href: '/login', returnHere: true };

/**
 * The sidebar profile for the Auth state — the composition root's bridge between Auth and the
 * Workspace (which never imports Auth, rule F7). Signed in: avatar, name, demo status, a link to the
 * account page (where "Вийти" is).
 */
export function toWorkspaceAccount(status: AuthStatus, session: AuthSession | null): WorkspaceAccount {
  if (status === 'restoring') return RESTORING;
  if (status === 'unverified') return UNVERIFIED;
  if (status === 'unavailable') return UNAVAILABLE;
  if (!session) return GUEST;
  const { user } = session;
  const caption = session.kind === 'demo' ? DEMO_CAPTION : `@${user.handle}`;
  return { name: user.displayName, initials: user.initials, label: `Профіль: ${user.displayName}, ${caption}`, caption, href: '/account' };
}
