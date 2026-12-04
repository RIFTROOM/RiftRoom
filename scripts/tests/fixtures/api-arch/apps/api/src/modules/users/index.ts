// Public API of the users fixture module.
export const USERS_FACADE = Symbol('USERS_FACADE');
/** An event type other modules may import as a type (B2). */
export interface UserRegistered {
  readonly userId: string;
}
