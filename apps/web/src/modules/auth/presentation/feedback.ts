import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { AuthOutcome } from '../application/use-cases/auth-use-cases';
import type { FieldErrors, FieldName } from '../domain/forms';
import { useAuthModule, useAuthState } from './context';
import { authErrorText, noticeFor } from './copy';
import { focusFirstInvalid } from './form';

/**
 * Field errors and the form message of one Auth form, and how an outcome lands in them: invalid
 * fields → errors under them, focus on the first; a refused operation → the form's alert.
 * Form values are never kept here — they are read from the form on submit (FormData).
 */
export function useFormFeedback() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  /** Returns true on success. */
  function apply(result: AuthOutcome): boolean {
    if (result.ok) return true;
    if ('fields' in result.error) {
      const { fields } = result.error;
      // Render the errors first, so the focused field is read together with its error.
      flushSync(() => setErrors(fields));
      focusFirstInvalid(formRef.current, fields);
    } else if (result.error.code !== 'cancelled') {
      setFormError(authErrorText[result.error.code]);
    }
    return false;
  }

  /** Typing into a field clears its error and the form's: they no longer describe what is there. */
  function onChange(event: FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name as FieldName;
    setFormError(null);
    if (name in errors) setErrors(({ [name]: _cleared, ...rest }) => rest);
  }

  function reset() {
    setErrors({});
    setFormError(null);
  }

  return { formRef, errors, formError, apply, onChange, reset };
}

/** True while a form operation runs (restoring the session at start is not one). */
export function useBusy(): boolean {
  const operation = useAuthState((state) => state.operation);
  return operation !== null && operation !== 'restore';
}

/** The store's notice when the screen opened (expired session, password changed): shown once, then cleared. */
export function useInitialNotice(): string | null {
  const { store, useCases } = useAuthModule();
  const [notice] = useState(() => store.getState().notice);
  useEffect(() => {
    if (notice) useCases.clearNotice();
  }, [notice, useCases]);
  return notice ? noticeFor(notice, useCases.mode) : null;
}
