export const LOGIN_BACKOFF = Symbol('LoginBackoff');

/** Subject identifies a canonical address and peer, independently of whether the account exists. */
export interface LoginBackoff {
  remaining(subject: string): Promise<number>;
  failed(subject: string): Promise<void>;
}
