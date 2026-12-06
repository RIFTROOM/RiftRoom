import {
  checkConfirmation,
  checkCurrentPassword,
  checkNewPassword,
  parseCode,
  parseDisplayName,
  parseEmail,
  parseHandle,
  type CodeError,
  type ConfirmationError,
  type DisplayNameError,
  type Email,
  type EmailError,
  type HandleError,
  type PasswordError,
} from './credentials';
import { fail, ok, type Result } from './result';

/*
 * The Auth forms as a whole: raw form values → a valid input for the AuthApiPort, or the error of
 * every invalid field at once (so the form can show them all and focus the first).
 */

export type FieldName = 'displayName' | 'handle' | 'email' | 'password' | 'confirmPassword' | 'code';
/**
 * The server's answers about a field (an account): `handle-taken` — another account has it (handles are public, so
 * this is no enumeration); `password-too-common` / `password-rejected` — the server's password policy refused it.
 */
export type ServerFieldError = 'handle-taken' | 'name-invalid' | 'password-too-common' | 'password-rejected';
export type FieldError = EmailError | PasswordError | DisplayNameError | ConfirmationError | CodeError | HandleError | ServerFieldError;
export type FieldErrors = Readonly<Partial<Record<FieldName, FieldError>>>;

export interface LoginInput {
  readonly email: Email;
  readonly password: string;
}

export interface RegistrationInput {
  readonly displayName: string;
  /** Required for an account (AUTH-1); the demo profile has none (null). */
  readonly handle: string | null;
  readonly email: Email;
  readonly password: string;
}

/** A new password set through a reset link: the token comes from the link, never from a form field. */
export interface PasswordResetLinkInput {
  readonly token: string;
  readonly password: string;
}

export interface VerificationInput {
  readonly email: Email;
  readonly code: string;
}

export interface PasswordResetInput {
  readonly email: Email;
  readonly code: string;
  readonly password: string;
}

type Checked = Result<unknown, FieldError>;

function collect(checks: Partial<Record<FieldName, Checked>>): FieldErrors {
  const errors: Partial<Record<FieldName, FieldError>> = {};
  for (const [field, result] of Object.entries(checks) as [FieldName, Checked][]) {
    if (!result.ok) errors[field] = result.error;
  }
  return errors;
}

const hasErrors = (errors: FieldErrors) => Object.keys(errors).length > 0;

export function validateLogin(raw: { email: string; password: string }): Result<LoginInput, FieldErrors> {
  const email = parseEmail(raw.email);
  const password = checkCurrentPassword(raw.password);
  const errors = collect({ email, password });
  if (hasErrors(errors) || !email.ok || !password.ok) return fail(errors);
  return ok({ email: email.value, password: password.value });
}

export function validateRegistration(
  raw: { displayName: string; handle?: string; email: string; password: string; confirmPassword: string },
  { requireHandle = false }: { requireHandle?: boolean } = {},
): Result<RegistrationInput, FieldErrors> {
  const displayName = parseDisplayName(raw.displayName);
  const handle = requireHandle ? parseHandle(raw.handle ?? '') : ok(null);
  const email = parseEmail(raw.email);
  const password = checkNewPassword(raw.password);
  const confirmPassword = checkConfirmation(raw.password, raw.confirmPassword);
  const errors = collect({ displayName, handle, email, password, confirmPassword });
  if (hasErrors(errors) || !displayName.ok || !handle.ok || !email.ok || !password.ok) return fail(errors);
  return ok({ displayName: displayName.value, handle: handle.value, email: email.value, password: password.value });
}

/** A new password (twice) for a reset link. */
export function validateNewPassword(raw: { password: string; confirmPassword: string }): Result<string, FieldErrors> {
  const password = checkNewPassword(raw.password);
  const confirmPassword = checkConfirmation(raw.password, raw.confirmPassword);
  const errors = collect({ password, confirmPassword });
  if (hasErrors(errors) || !password.ok) return fail(errors);
  return ok(password.value);
}

export function validateVerification(email: Email, raw: { code: string }): Result<VerificationInput, FieldErrors> {
  const code = parseCode(raw.code);
  return code.ok ? ok({ email, code: code.value }) : fail({ code: code.error });
}

export function validateResetRequest(raw: { email: string }): Result<Email, FieldErrors> {
  const email = parseEmail(raw.email);
  return email.ok ? ok(email.value) : fail({ email: email.error });
}

export function validatePasswordReset(email: Email, raw: { code: string; password: string; confirmPassword: string }): Result<PasswordResetInput, FieldErrors> {
  const code = parseCode(raw.code);
  const password = checkNewPassword(raw.password);
  const confirmPassword = checkConfirmation(raw.password, raw.confirmPassword);
  const errors = collect({ code, password, confirmPassword });
  if (hasErrors(errors) || !code.ok || !password.ok) return fail(errors);
  return ok({ email, code: code.value, password: password.value });
}
