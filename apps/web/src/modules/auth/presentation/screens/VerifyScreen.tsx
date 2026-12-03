import { useId, type FormEvent } from 'react';
import { AuthMessages, DemoCode } from '@riftroom/ui';
import type { PendingVerification } from '../../application/state/auth-store';
import { withReturnTo } from '../../domain/return-to';
import { useAuthModule, useAuthState } from '../context';
import { copy } from '../copy';
import { useBusy, useFormFeedback } from '../feedback';
import { AuthLink, AuthPage, GuestOnly, SubmitButton, TextField, readForm, useCancelOnLeave, useInitialFocus, useReturnTo } from '../form';

/** Route `/verify`: the code of the registration in progress → signed in, back to `returnTo`. */
export function VerifyScreen() {
  return (
    <GuestOnly>
      <Verify />
    </GuestOnly>
  );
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
