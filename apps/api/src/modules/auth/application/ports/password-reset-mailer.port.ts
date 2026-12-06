/** Nest token of the port. */
export const PASSWORD_RESET_MAILER = Symbol('PasswordResetMailer');

export interface PasswordResetLinkMail {
  /** The canonical e-mail address of the account. */
  readonly to: string;
  /** The reset token — the secret. Goes only into the mail's link; never logged. */
  readonly token: string;
}

export interface PasswordChangedMail {
  /** The canonical e-mail address of the account. */
  readonly to: string;
}

/**
 * Mails of password reset (AUTH-5): the reset link, and the notice that the password was changed (SECURITY §2). Both
 * are handed over only after the unit of work has committed, never inside it, and return at once: delivery happens
 * in the background and never reaches the request. A lost link is recovered by asking again; a lost notice changes
 * nothing that was done.
 */
export interface PasswordResetMailer {
  sendResetLink(mail: PasswordResetLinkMail): void;
  sendPasswordChanged(mail: PasswordChangedMail): void;
}
