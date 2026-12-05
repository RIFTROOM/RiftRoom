/** Nest token of the port. */
export const VERIFICATION_MAILER = Symbol('VerificationMailer');

export interface VerificationMail {
  /** The canonical e-mail address of the account. */
  readonly to: string;
  /** The link token — the secret. Goes only into the mail's link; never logged. */
  readonly token: string;
}

/**
 * Sends the verification link (AUTH-1). Called after the unit of work that issued the token has committed, never
 * inside it: SMTP never holds a transaction open. `send` only hands the mail over and returns at once — delivery,
 * retries and failures happen in the background and never reach the request, so a mail server problem cannot
 * tell anyone whether an address has an account. A mail that is never delivered is recovered by resending
 * (AUTH-2): the account keeps its unverified state and a new link can be requested.
 */
export interface VerificationMailer {
  send(mail: VerificationMail): void;
}
