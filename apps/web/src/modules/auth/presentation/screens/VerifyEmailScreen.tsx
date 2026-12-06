import { useState } from 'react';
import { Navigate } from 'react-router';
import { AuthMessages, Button, LoaderCircle } from '@riftroom/ui';
import { useAuthModule, useAuthState } from '../context';
import { authErrorText, copy } from '../copy';
import { useBusy } from '../feedback';
import { AuthLink, AuthPage, useCancelOnLeave, useLinkToken } from '../form';

type Outcome = { readonly kind: 'done' } | { readonly kind: 'failed'; readonly message: string };

/**
 * Route `/verify-email#token=…` — the link of the verification mail (an account). The token is read into memory
 * and removed from the address bar and history at once; opening the page changes nothing (no request is sent
 * by a GET or on load): the address is confirmed when the user presses "Підтвердити". Verification is not a
 * sign-in — afterwards the session of this browser's cookie is read again, and the page says what it found.
 * Open to every state (the link may be opened signed in, unverified or as a guest).
 */
export function VerifyEmailScreen() {
  const { useCases } = useAuthModule();
  // The demo confirms with a code on `/verify`; it has no links.
  return useCases.mode === 'account' ? <VerifyEmailLink /> : <Navigate to="/verify" replace />;
}

function VerifyEmailLink() {
  const token = useLinkToken();
  // Keyed by the token: a new link starts afresh (no outcome of the previous one carried over).
  return token === null ? <MissingToken /> : <ConfirmEmail key={token} token={token} />;
}

function MissingToken() {
  return (
    <AuthPage
      title={copy.verifyEmail.missingTitle}
      description={copy.verifyEmail.missing}
      footer={
        <AuthLink to="/" className="self-start">
          {copy.backHome}
        </AuthLink>
      }
    >
      <AuthLink to="/verify" className="self-start text-body">
        {copy.verifyEmail.requestNew}
      </AuthLink>
    </AuthPage>
  );
}

function ConfirmEmail({ token }: { token: string }) {
  const { useCases } = useAuthModule();
  const status = useAuthState((state) => state.status);
  // The session is still being read on arrival: wait for it (the confirmation then reads it again anyway).
  const busy = useBusy();
  const blocked = busy || status === 'restoring';
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  useCancelOnLeave();

  async function onConfirm() {
    if (blocked || outcome?.kind === 'done') return;
    setOutcome(null);
    const result = await useCases.confirmEmail(token);
    if (result.ok) setOutcome({ kind: 'done' });
    else if ('code' in result.error && result.error.code !== 'cancelled') setOutcome({ kind: 'failed', message: authErrorText[result.error.code] });
  }

  if (outcome?.kind === 'done') {
    const signedIn = status === 'authenticated';
    const message = signedIn ? copy.verifyEmail.doneSignedIn : status === 'unavailable' ? copy.verifyEmail.doneUnknown : copy.verifyEmail.doneGuest;
    return (
      <AuthPage title={copy.verifyEmail.doneTitle}>
        <AuthMessages error={null} status={message} />
        <AuthLink to={signedIn ? '/' : '/login'} className="self-start text-body">
          {signedIn ? copy.verifyEmail.continue : copy.verifyEmail.login}
        </AuthLink>
      </AuthPage>
    );
  }

  return (
    <AuthPage
      title={copy.verifyEmail.title}
      description={copy.verifyEmail.description}
      footer={
        <AuthLink to="/verify" className="self-start">
          {copy.verifyEmail.requestNew}
        </AuthLink>
      }
    >
      <AuthMessages error={outcome?.kind === 'failed' ? outcome.message : null} status={busy ? copy.verifyEmail.submitting : null} />
      <Button type="button" size="lg" aria-disabled={blocked || undefined} className="h-11 w-full text-base aria-disabled:opacity-70" onClick={onConfirm}>
        {busy && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
        {busy ? copy.verifyEmail.submitting : copy.verifyEmail.submit}
      </Button>
    </AuthPage>
  );
}
