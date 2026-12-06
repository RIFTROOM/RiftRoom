import { useId, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { AuthMessages, DemoCode } from '@riftroom/ui';
import type { PendingPasswordReset } from '../../application/state/auth-store';
import { withReturnTo } from '../../domain/return-to';
import { useAuthModule, useAuthState } from '../context';
import { copy } from '../copy';
import { useBusy, useFormFeedback } from '../feedback';
import { AuthLink, AuthPage, GuestOnly, PasswordField, SubmitButton, TextField, readForm, useCancelOnLeave, useInitialFocus, useLinkToken, useReturnTo } from '../form';

/** Route `/forgot-password`: an email → a reset code (demo: shown on the next screen; nothing is sent). */
export function ForgotPasswordScreen() {
  return (
    <GuestOnly>
      <ForgotPasswordForm />
    </GuestOnly>
  );
}

function ForgotPasswordForm() {
  const { useCases } = useAuthModule();
  const lastEmail = useAuthState((state) => state.lastEmail);
  const navigate = useNavigate();
  const busy = useBusy();
  const returnTo = useReturnTo();
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    if (feedback.apply(await useCases.requestPasswordReset(readForm(event.currentTarget, ['email'] as const)))) {
      void navigate(withReturnTo('/reset-password', returnTo));
    }
  }

  const byLink = useCases.mode === 'account';
  const submit = byLink ? copy.forgot.linkSubmit : copy.forgot.submit;
  const submitting = byLink ? copy.forgot.linkSubmitting : copy.forgot.submitting;

  return (
    <AuthPage
      title={copy.forgot.title}
      description={byLink ? copy.forgot.linkDescription : copy.forgot.description}
      footer={
        <>
          <span>
            {copy.forgot.remembered} <AuthLink to={withReturnTo('/login', returnTo)}>{copy.forgot.login}</AuthLink>
          </span>
          <AuthLink to="/" className="self-start">
            {copy.backHome}
          </AuthLink>
        </>
      }
    >
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        <TextField id={`${id}-email`} name="email" label={copy.email} errors={feedback.errors} type="email" autoComplete="username" defaultValue={lastEmail ?? ''} readOnly={busy} />
        <AuthMessages error={feedback.formError} status={busy ? submitting : null} />
        <SubmitButton busy={busy} label={submit} busyLabel={submitting} />
      </form>
    </AuthPage>
  );
}

/**
 * Route `/reset-password`. Demo: the code of the reset in progress + a new password twice → `/login`. Account: the
 * link of the reset mail (`#token=…`, read into memory and removed from the address bar and history at once) + a
 * new password twice; the reset ends every session and signs nobody in → `/login`. Opened without a token right
 * after asking for it, the page says to check the mail. The link is open to every state (no guard).
 */
export function ResetPasswordScreen() {
  const { useCases } = useAuthModule();
  if (useCases.mode === 'account') return <ResetByLink />;
  return (
    <GuestOnly>
      <ResetPassword />
    </GuestOnly>
  );
}

function ResetByLink() {
  const token = useLinkToken();
  const pending = useAuthState((state) => state.passwordReset);
  const returnTo = useReturnTo();
  if (token !== null) return <ResetByLinkForm key={token} token={token} returnTo={returnTo} />;
  const sent = pending?.delivery.channel === 'email' ? pending.delivery.destination : null;
  return (
    <AuthPage
      title={sent ? copy.reset.linkSentTitle : copy.reset.missingTitle}
      description={sent ? copy.reset.linkSent(sent) : copy.reset.linkMissing}
      footer={
        <AuthLink to="/" className="self-start">
          {copy.backHome}
        </AuthLink>
      }
    >
      <AuthLink to={withReturnTo(sent ? '/login' : '/forgot-password', returnTo)} className="self-start text-body">
        {sent ? copy.forgot.login : copy.reset.restart}
      </AuthLink>
    </AuthPage>
  );
}

function ResetByLinkForm({ token, returnTo }: { token: string; returnTo: string }) {
  const { useCases } = useAuthModule();
  const status = useAuthState((state) => state.status);
  const navigate = useNavigate();
  const busy = useBusy();
  const blocked = busy || status === 'restoring';
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked) return;
    feedback.reset();
    const values = readForm(event.currentTarget, ['password', 'confirmPassword'] as const);
    // Replace: Back must not return to a reset that is already used up. The sign-in form shows the notice.
    if (feedback.apply(await useCases.resetPasswordWithLink(token, values))) void navigate(withReturnTo('/login', returnTo), { replace: true });
  }

  return (
    <AuthPage
      title={copy.reset.title}
      description={copy.reset.linkDescription}
      footer={
        <AuthLink to={withReturnTo('/forgot-password', returnTo)} className="self-start">
          {copy.reset.restart}
        </AuthLink>
      }
    >
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        <PasswordField id={`${id}-password`} name="password" label={copy.newPassword} hint={copy.passwordHint} errors={feedback.errors} autoComplete="new-password" readOnly={busy} />
        <PasswordField id={`${id}-confirm`} name="confirmPassword" label={copy.confirmPassword} errors={feedback.errors} autoComplete="new-password" readOnly={busy} />
        <AuthMessages error={feedback.formError} status={busy ? copy.reset.submitting : null} />
        <SubmitButton busy={busy} label={copy.reset.submit} busyLabel={copy.reset.submitting} />
      </form>
    </AuthPage>
  );
}

function ResetPassword() {
  const pending = useAuthState((state) => state.passwordReset);
  const returnTo = useReturnTo();
  if (!pending) {
    // A deep link or a reload: the reset request lived in memory only ("link invalid / expired").
    return (
      <AuthPage
        title={copy.reset.missingTitle}
        description={copy.reset.missing}
        footer={
          <AuthLink to="/" className="self-start">
            {copy.backHome}
          </AuthLink>
        }
      >
        <AuthLink to={withReturnTo('/forgot-password', returnTo)} className="self-start text-body">
          {copy.reset.restart}
        </AuthLink>
      </AuthPage>
    );
  }
  return <ResetPasswordForm pending={pending} returnTo={returnTo} />;
}

function ResetPasswordForm({ pending, returnTo }: { pending: PendingPasswordReset; returnTo: string }) {
  const { useCases } = useAuthModule();
  const navigate = useNavigate();
  const busy = useBusy();
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    const values = readForm(event.currentTarget, ['code', 'password', 'confirmPassword'] as const);
    // Replace: Back must not return to a reset that is already used up.
    if (feedback.apply(await useCases.resetPassword(values))) void navigate(withReturnTo('/login', returnTo), { replace: true });
  }

  const { delivery } = pending;
  return (
    <AuthPage
      title={copy.reset.title}
      description={copy.reset.description(pending.email)}
      footer={
        <AuthLink to={withReturnTo('/forgot-password', returnTo)} className="self-start">
          {copy.reset.restart}
        </AuthLink>
      }
    >
      {delivery.channel === 'demo' ? (
        <DemoCode label={copy.reset.demoCodeLabel} code={delivery.code} description={copy.reset.demoCodeDescription} />
      ) : (
        <p className="text-body text-muted-foreground">{copy.reset.emailSent(delivery.destination)}</p>
      )}
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        {/* The account the new password is for — lets password managers save it under the right name. */}
        <input type="email" name="username" autoComplete="username" value={pending.email} readOnly hidden />
        <TextField id={`${id}-code`} name="code" label={copy.code} hint={copy.codeHint} errors={feedback.errors} inputMode="numeric" autoComplete="one-time-code" maxLength={12} readOnly={busy} />
        <PasswordField id={`${id}-password`} name="password" label={copy.newPassword} hint={copy.passwordHint} errors={feedback.errors} autoComplete="new-password" readOnly={busy} />
        <PasswordField id={`${id}-confirm`} name="confirmPassword" label={copy.confirmPassword} errors={feedback.errors} autoComplete="new-password" readOnly={busy} />
        <AuthMessages error={feedback.formError} status={busy ? copy.reset.submitting : null} />
        <SubmitButton busy={busy} label={copy.reset.submit} busyLabel={copy.reset.submitting} />
      </form>
    </AuthPage>
  );
}
