import { useState } from 'react';
import { Avatar, AvatarFallback, Badge, Button, LoaderCircle, LogOut } from '@riftroom/ui';
import type { AuthSession } from '../../domain/session';
import { useAuthModule, useAuthState } from '../context';
import { copy, sessionEndsLabel } from '../copy';
import { AuthLink, AuthPage, RequireSession } from '../form';

const ACCOUNT_PATH = '/account';

/** Route `/account`: the demo profile of this tab and "Вийти". A guest is sent to sign in first. */
export function AccountScreen() {
  return (
    <RequireSession path={ACCOUNT_PATH}>
      <Account />
    </RequireSession>
  );
}

function Account() {
  const session = useAuthState((state) => state.session);
  // RequireSession guarantees a session; it can still end while this renders (logout, expiry).
  if (!session) return null;
  return <AccountDetails session={session} />;
}

function AccountDetails({ session }: { session: AuthSession }) {
  const { useCases } = useAuthModule();
  const [leaving, setLeaving] = useState(false);
  const { user } = session;

  async function onLogout() {
    if (leaving) return;
    setLeaving(true);
    // The session ends at once; RequireSession then takes the user Home (open to guests — no product
    // decision makes signing in mandatory).
    await useCases.logout();
  }

  return (
    <AuthPage
      title={copy.account.title}
      description={copy.account.description}
      footer={
        <AuthLink to="/" className="self-start">
          {copy.backHome}
        </AuthLink>
      }
    >
      <section aria-label={user.displayName} className="flex items-center gap-4">
        <Avatar aria-hidden="true" className="size-14">
          <AvatarFallback className="bg-surface-2 text-lead text-foreground">{user.initials}</AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-title font-semibold text-foreground">{user.displayName}</p>
          {session.kind === 'demo' && (
            <Badge variant="outline" className="self-start border-border text-muted-foreground">
              {copy.account.demoStatus}
            </Badge>
          )}
        </div>
      </section>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-body">
        <dt className="text-muted-foreground">{copy.account.emailLabel}</dt>
        <dd className="min-w-0 truncate text-foreground">{user.email}</dd>
        <dt className="text-muted-foreground">{copy.account.sessionLabel}</dt>
        <dd className="text-foreground">{sessionEndsLabel(session.expiresAt)}</dd>
      </dl>
      {session.kind === 'demo' && <p className="text-caption text-muted-foreground">{copy.account.demoExplanation}</p>}
      <Button type="button" variant="outline" size="lg" aria-disabled={leaving || undefined} className="h-11 w-full text-base aria-disabled:opacity-70" onClick={onLogout}>
        {leaving ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" />}
        {leaving ? copy.account.loggingOut : copy.account.logout}
      </Button>
    </AuthPage>
  );
}
