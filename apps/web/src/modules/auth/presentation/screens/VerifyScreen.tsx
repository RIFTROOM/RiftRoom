import { useId, useState, type FormEvent } from 'react';
import { AuthMessages, Button, DemoCode, LoaderCircle, LogOut } from '@riftroom/ui';
import type { PendingVerification } from '../../application/state/auth-store';
import { withReturnTo } from '../../domain/return-to';
import { useAuthModule, useAuthState } from '../context';
import { copy } from '../copy';
import { useBusy, useFormFeedback, useInitialNotice } from '../feedback';
import { AuthLink, AuthPage, ExternalLink, GuestOnly, SubmitButton, TextField, readForm, useCancelOnLeave, useInitialFocus, useReturnTo } from '../form';

/**
 * Route `/verify`. Demo: the code of the registration in progress → signed in, back to `returnTo`. Account: where
 * a new registration — or an unverified account session — waits for the link in the e-mail; it can only ask for
 * the letter again or sign out (an unverified session reaches nothing else).
 */
export function VerifyScreen() {
  const { useCases } = useAuthModule();
  return <GuestOnly allowUnverified>{useCases.mode === 'account' ? <VerifyByLink /> : <Verify />}</GuestOnly>;
}

function Verify() {
  const pending = useAuthState((state) => state.verification);
  const returnTo = useReturnTo();
  if (!pending) {
    // A deep link or a reload: the registration lived in memory only.
    return (
      <AuthPage
        title={copy.verify.missingTitle}
        description={copy.verify.missing}
        footer={
          <AuthLink to="/" className="self-start">
            {copy.backHome}
          </AuthLink>
        }
      >
        <AuthLink to={withReturnTo('/register', returnTo)} className="self-start text-body">
          {copy.verify.restart}
        </AuthLink>
      </AuthPage>
    );
  }
  return <VerifyForm pending={pending} returnTo={returnTo} />;
}

function VerifyForm({ pending, returnTo }: { pending: PendingVerification; returnTo: string }) {
  const { useCases } = useAuthModule();
  const busy = useBusy();
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    // Success signs the user in; GuestOnly then sends them on to `returnTo`.
    feedback.apply(await useCases.verify(readForm(event.currentTarget, ['code'] as const)));
  }

  const { delivery } = pending;
  return (
    <AuthPage
      title={copy.verify.title}
      description={copy.verify.description(pending.email)}
      footer={
        <AuthLink to={withReturnTo('/register', returnTo)} className="self-start">
          {copy.verify.restart}
        </AuthLink>
      }
    >
      {delivery.channel === 'demo' ? (
        <DemoCode label={copy.verify.demoCodeLabel} code={delivery.code} description={copy.verify.demoCodeDescription} />
      ) : (
        <p className="text-body text-muted-foreground">{copy.verify.emailSent(delivery.destination)}</p>
      )}
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        <TextField
          id={`${id}-code`}
          name="code"
          label={copy.code}
          hint={copy.codeHint}
          errors={feedback.errors}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={12}
          readOnly={busy}
        />
        <AuthMessages error={feedback.formError} status={busy ? copy.verify.submitting : null} />
        <SubmitButton busy={busy} label={copy.verify.submit} busyLabel={copy.verify.submitting} />
      </form>
    </AuthPage>
  );
}

/** Account: "open the link from the e-mail" — a new letter (neutral answer) and, for an unverified session, sign-out. */
function VerifyByLink() {
  const { useCases } = useAuthModule();
  const status = useAuthState((state) => state.status);
  const operation = useAuthState((state) => state.operation);
  const pending = useAuthState((state) => state.verification);
  const lastEmail = useAuthState((state) => state.lastEmail);
  const notice = useInitialNotice();
  const busy = useBusy();
  const returnTo = useReturnTo();
  const feedback = useFormFeedback();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);
  const unverifiedSession = status === 'unverified';

  async function onResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    setLogoutError(null);
    feedback.apply(await useCases.resendVerification(readForm(event.currentTarget, ['email'] as const)));
  }

  async function onLogout() {
    if (busy) return;
    setLogoutError(null);
    const result = await useCases.logout();
    if (!result.ok && result.error === 'unavailable') setLogoutError(copy.account.logoutFailed);
  }

  const resending = busy && operation === 'resend';
  const leaving = busy && operation === 'logout';
  const sent = pending?.delivery.channel === 'email' ? copy.verify.linkSent(pending.delivery.destination) : null;

  return (
    <AuthPage
      title={copy.verify.title}
      description={unverifiedSession ? copy.verify.unverifiedDescription : copy.verify.linkDescription}
      footer={
        unverifiedSession ? undefined : (
          <>
            <AuthLink to={withReturnTo('/login', returnTo)} className="self-start">
              {copy.verifyEmail.login}
            </AuthLink>
            <AuthLink to="/" className="self-start">
              {copy.backHome}
            </AuthLink>
          </>
        )
      }
    >
      {useCases.localMailbox && (
        <p className="rounded-lg bg-surface-2 px-4 py-3 text-body">
          {copy.verify.localMail} <ExternalLink href={useCases.localMailbox}>{copy.verify.localMailOpen}</ExternalLink>
        </p>
      )}
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} aria-label={copy.verify.resendTitle} className="flex flex-col gap-5" onSubmit={onResend} onChange={feedback.onChange}>
        <TextField
          id={`${id}-email`}
          name="email"
          label={copy.email}
          errors={feedback.errors}
          type="email"
          autoComplete="username"
          defaultValue={pending?.email ?? lastEmail ?? ''}
          readOnly={busy}
        />
        <AuthMessages error={feedback.formError ?? logoutError} status={resending ? copy.verify.resending : leaving ? copy.verify.loggingOut : (sent ?? notice)} />
        <SubmitButton busy={resending} label={copy.verify.resend} busyLabel={copy.verify.resending} variant="outline" />
      </form>
      {unverifiedSession && (
        <div className="flex flex-col gap-3">
          <Button type="button" variant="outline" size="lg" aria-disabled={busy || undefined} className="h-11 w-full text-base aria-disabled:opacity-70" onClick={onLogout}>
            {leaving ? <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" /> : <LogOut aria-hidden="true" />}
            {leaving ? copy.verify.loggingOut : copy.verify.logout}
          </Button>
        </div>
      )}
    </AuthPage>
  );
}
