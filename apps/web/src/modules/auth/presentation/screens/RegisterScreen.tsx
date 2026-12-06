import { useId, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { AuthMessages } from '@riftroom/ui';
import { withReturnTo } from '../../domain/return-to';
import { useAuthModule } from '../context';
import { copy } from '../copy';
import { useBusy, useFormFeedback } from '../feedback';
import { AuthLink, AuthPage, GuestOnly, PasswordField, SubmitButton, TextField, readForm, useCancelOnLeave, useInitialFocus, useIsDemo, useReturnTo } from '../form';

/**
 * Route `/register`: name (and, for an account, a handle), email, password twice → `/verify` (no session until the
 * address is confirmed). An account's answer is neutral: the next screen says a letter was sent if it can be.
 */
export function RegisterScreen() {
  return (
    <GuestOnly>
      <RegisterForm />
    </GuestOnly>
  );
}

function RegisterForm() {
  const { useCases } = useAuthModule();
  const navigate = useNavigate();
  const busy = useBusy();
  const demo = useIsDemo();
  const withHandle = useCases.mode === 'account';
  const returnTo = useReturnTo();
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    const values = readForm(event.currentTarget, ['displayName', 'handle', 'email', 'password', 'confirmPassword'] as const);
    if (feedback.apply(await useCases.register(values))) void navigate(withReturnTo('/verify', returnTo));
  }

  return (
    <AuthPage
      title={copy.register.title}
      description={copy.register.description}
      footer={
        <>
          <span>
            {copy.register.haveAccount} <AuthLink to={withReturnTo('/login', returnTo)}>{copy.register.login}</AuthLink>
          </span>
          <AuthLink to="/" className="self-start">
            {copy.backHome}
          </AuthLink>
        </>
      }
    >
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        <TextField id={`${id}-name`} name="displayName" label={copy.displayName} errors={feedback.errors} autoComplete="name" autoCapitalize="words" readOnly={busy} />
        {withHandle && (
          <TextField
            id={`${id}-handle`}
            name="handle"
            label={copy.handle}
            hint={copy.handleHint}
            errors={feedback.errors}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={31}
            readOnly={busy}
          />
        )}
        <TextField id={`${id}-email`} name="email" label={copy.email} errors={feedback.errors} type="email" autoComplete="username" readOnly={busy} />
        <PasswordField id={`${id}-password`} name="password" label={copy.password} errors={feedback.errors} hint={copy.passwordHint} autoComplete="new-password" readOnly={busy} />
        <PasswordField id={`${id}-confirm`} name="confirmPassword" label={copy.confirmPassword} errors={feedback.errors} autoComplete="new-password" readOnly={busy} />
        {demo && <p className="text-caption text-muted-foreground">{copy.demoPasswordNote}</p>}
        <AuthMessages error={feedback.formError} status={busy ? copy.register.submitting : null} />
        <SubmitButton busy={busy} label={copy.register.submit} busyLabel={copy.register.submitting} />
      </form>
    </AuthPage>
  );
}
