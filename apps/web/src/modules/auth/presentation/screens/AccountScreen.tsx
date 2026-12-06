import { useCallback, useEffect, useState } from 'react';
import { AuthMessages, Avatar, AvatarFallback, Badge, Button, LoaderCircle, LogOut } from '@riftroom/ui';
import type { SessionListing } from '../../application/ports/auth-api.port';
import type { AuthSession } from '../../domain/session';
import { useAuthModule, useAuthState } from '../context';
import { copy, lastSeenLabel, sessionEndsLabel } from '../copy';
import { AuthLink, AuthPage, RequireSession } from '../form';

const ACCOUNT_PATH = '/account';

/** Route `/account`: the profile, its sessions (an account) and "Вийти". A guest is sent to sign in first. */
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
  const leaving = useAuthState((state) => state.operation === 'logout');
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const { user } = session;
  const demo = session.kind === 'demo';

  async function onLogout() {
    if (leaving) return;
    setLogoutError(null);
    // Once the session has ended where it is kept, RequireSession takes the user Home (open to guests). If the
    // API could not end it, the user stays signed in and is told so — never a false "signed out".
    const result = await useCases.logout();
    if (!result.ok && result.error === 'unavailable') setLogoutError(copy.account.logoutFailed);
  }

  return (
    <AuthPage
      title={copy.account.title}
      description={demo ? copy.account.description : copy.account.accountDescription}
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
          {demo && (
            <Badge variant="outline" className="self-start border-border text-muted-foreground">
              {copy.account.demoStatus}
            </Badge>
          )}
        </div>
      </section>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-body">
        {user.email !== null ? (
          <>
            <dt className="text-muted-foreground">{copy.account.emailLabel}</dt>
            <dd className="min-w-0 truncate text-foreground">{user.email}</dd>
          </>
        ) : (
          <>
            <dt className="text-muted-foreground">{copy.account.handleLabel}</dt>
            <dd className="min-w-0 truncate text-foreground">@{user.handle}</dd>
          </>
        )}
        {session.expiresAt !== null && (
          <>
            <dt className="text-muted-foreground">{copy.account.sessionLabel}</dt>
            <dd className="text-foreground">{sessionEndsLabel(session.expiresAt)}</dd>
          </>
        )}
      </dl>
      <p className="text-caption text-muted-foreground">{demo ? copy.account.demoExplanation : copy.account.accountExplanation}</p>
      {useCases.canManageSessions && <SessionsSection />}
      <AuthMessages error={logoutError} status={leaving ? copy.account.loggingOut : null} />
      <Button type="button" variant="outline" size="lg" aria-disabled={leaving || undefined} className="h-11 w-full text-base aria-disabled:opacity-70" onClick={onLogout}>
        {leaving ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" />}
        {leaving ? copy.account.loggingOut : copy.account.logout}
      </Button>
    </AuthPage>
  );
}

type ListState = { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly listing: SessionListing };

/**
 * The account's sessions (AUTH-6): device, last activity, "Ця сесія"; end one other session or all others. The
 * current one ends only through "Вийти" (logout). Nothing is shown as done before the server confirmed it; the
 * list is read again after every change. A 401 ends the session here too (the use cases do it).
 */
function SessionsSection() {
  const { useCases } = useAuthModule();
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ readonly error: string | null; readonly status: string | null }>({ error: null, status: null });

  const load = useCallback(async () => {
    setList({ kind: 'loading' });
    const result = await useCases.listSessions();
    if (result.ok) setList({ kind: 'ready', listing: result.value });
    else if (result.error === 'unavailable') setList({ kind: 'failed' });
  }, [useCases]);

  useEffect(() => {
    let active = true;
    void useCases.listSessions().then((result) => {
      if (!active) return;
      if (result.ok) setList({ kind: 'ready', listing: result.value });
      else if (result.error === 'unavailable') setList({ kind: 'failed' });
    });
    return () => {
      active = false;
    };
  }, [useCases]);

  async function onRevoke(sessionId: string) {
    if (pending) return;
    setPending(sessionId);
    setMessage({ error: null, status: null });
    const result = await useCases.revokeSession(sessionId);
    setPending(null);
    if (result.ok) {
      setMessage({ error: null, status: copy.sessions.revoked });
      await load();
    } else if (result.error === 'unavailable') {
      setMessage({ error: copy.sessions.revokeFailed, status: null });
    }
  }

  async function onRevokeOthers() {
    if (pending) return;
    setPending('others');
    setMessage({ error: null, status: null });
    const result = await useCases.revokeOtherSessions();
    setPending(null);
    if (result.ok) {
      setMessage({ error: null, status: copy.sessions.revokedOthers(result.value) });
      await load();
    } else if (result.error === 'unavailable') {
      setMessage({ error: copy.sessions.revokeFailed, status: null });
    }
  }

  const others = list.kind === 'ready' ? list.listing.sessions.filter(({ current }) => !current) : [];
  const busy = pending !== null;

  return (
    <section aria-labelledby="account-sessions-title" aria-busy={list.kind === 'loading' || busy || undefined} className="flex flex-col gap-4" data-testid="account-sessions">
      <div className="flex flex-col gap-1">
        <h2 id="account-sessions-title" className="text-lead font-semibold text-foreground">
          {copy.sessions.title}
        </h2>
        <p className="text-caption text-muted-foreground">{copy.sessions.description}</p>
      </div>
      {list.kind === 'loading' && (
        <output className="block text-body text-muted-foreground">{copy.sessions.loading}</output>
      )}
      {list.kind === 'failed' && (
        <div className="flex flex-col gap-3">
          <AuthMessages error={copy.sessions.failed} status={null} />
          <Button type="button" variant="outline" className="self-start" onClick={() => void load()}>
            {copy.sessions.retry}
          </Button>
        </div>
      )}
      {list.kind === 'ready' && (
        <>
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {list.listing.sessions.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="account-session">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-body text-foreground">
                    {copy.sessions.device(item.device.kind, item.device.os, item.device.browser)}
                    {item.current && (
                      <Badge variant="outline" className="ml-2 border-border text-muted-foreground">
                        {copy.sessions.current}
                      </Badge>
                    )}
                  </p>
                  <p className="text-caption text-muted-foreground">{copy.sessions.lastSeen(lastSeenLabel(item.lastSeenAt))}</p>
                </div>
                {!item.current && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-disabled={busy || undefined}
                    aria-label={`${copy.sessions.revoke}: ${copy.sessions.device(item.device.kind, item.device.os, item.device.browser)}`}
                    className="aria-disabled:opacity-70"
                    onClick={() => void onRevoke(item.id)}
                  >
                    {pending === item.id && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
                    {pending === item.id ? copy.sessions.revoking : copy.sessions.revoke}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {others.length === 0 && <p className="text-caption text-muted-foreground">{copy.sessions.none}</p>}
          {list.listing.truncated && <p className="text-caption text-muted-foreground">{copy.sessions.truncated}</p>}
          {(others.length > 0 || list.listing.truncated) && (
            <Button type="button" variant="outline" aria-disabled={busy || undefined} className="self-start aria-disabled:opacity-70" onClick={() => void onRevokeOthers()}>
              {pending === 'others' && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
              {pending === 'others' ? copy.sessions.revokingOthers : copy.sessions.revokeOthers}
            </Button>
          )}
        </>
      )}
      <AuthMessages error={message.error} status={message.status} />
    </section>
  );
}
