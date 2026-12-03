import { useId, type FormEvent } from 'react';
import { AuthMessages, Button, LoaderCircle, Separator } from '@riftroom/ui';
import { withReturnTo } from '../../domain/return-to';
import { useAuthModule, useAuthState } from '../context';
import { copy } from '../copy';
import { useBusy, useFormFeedback, useInitialNotice } from '../feedback';
import { AuthLink, AuthPage, GuestOnly, PasswordField, SubmitButton, TextField, readForm, useCancelOnLeave, useInitialFocus, useIsDemo, useReturnTo } from '../form';

/** Route `/login`: email + password, or the demo session; afterwards back to `returnTo`. */
export function LoginScreen() {
  return (
    <GuestOnly>
      <LoginForm />
    </GuestOnly>
  );
}

function LoginForm() {
  const { useCases } = useAuthModule();
  const operation = useAuthState((state) => state.operation);
  const lastEmail = useAuthState((state) => state.lastEmail);
  const notice = useInitialNotice();
  const busy = useBusy();
  const demo = useIsDemo();
  const returnTo = useReturnTo();
  const feedback = useFormFeedback();
  const id = useId();
  useCancelOnLeave();
  useInitialFocus(feedback.formRef, lastEmail ? 'password' : undefined);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    feedback.reset();
    // Nothing else to do on success: GuestOnly sends the signed-in user on to `returnTo`.
    feedback.apply(await useCases.login(readForm(event.currentTarget, ['email', 'password'] as const)));
  }

  async function onDemo() {
    if (busy) return;
    feedback.reset();
    feedback.apply(await useCases.startDemoSession());
  }

  const signingIn = busy && operation === 'login';
  const startingDemo = busy && operation === 'demo';
  const status = signingIn ? copy.login.submitting : startingDemo ? copy.login.demoBusy : notice;

  return (
    <AuthPage
      title={copy.login.title}
      description={copy.login.description}
      footer={
        <>
          <span>
            {copy.login.noAccount} <AuthLink to={withReturnTo('/register', returnTo)}>{copy.login.register}</AuthLink>
          </span>
          <AuthLink to="/" className="self-start">
            {copy.backHome}
          </AuthLink>
        </>
      }
    >
      <form ref={feedback.formRef} method="post" noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={onSubmit} onChange={feedback.onChange}>
        <TextField
          id={`${id}-email`}
          name="email"
          label={copy.email}
          errors={feedback.errors}
          type="email"
          autoComplete="username"
          defaultValue={lastEmail ?? ''}
          readOnly={busy}
        />
        <div className="flex flex-col gap-2">
          <PasswordField id={`${id}-password`} name="password" label={copy.password} errors={feedback.errors} autoComplete="current-password" readOnly={busy} />
          <AuthLink to={withReturnTo('/forgot-password', returnTo)} className="self-end text-caption">
            {copy.login.forgot}
          </AuthLink>
        </div>
        {demo && <p className="text-caption text-muted-foreground">{copy.demoPasswordNote}</p>}
        <AuthMessages error={feedback.formError} status={status} />
        <SubmitButton busy={signingIn} label={copy.login.submit} busyLabel={copy.login.submitting} />
      </form>
      {demo && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3 text-caption text-muted-foreground" aria-hidden="true">
            <Separator className="flex-1" />
            {copy.or}
            <Separator className="flex-1" />
          </div>
          <Button type="button" variant="outline" size="lg" aria-disabled={busy || undefined} className="h-11 w-full text-base aria-disabled:opacity-70" onClick={onDemo}>
            {startingDemo && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
            {startingDemo ? copy.login.demoBusy : copy.login.demo}
          </Button>
        </div>
      )}
    </AuthPage>
  );
}
