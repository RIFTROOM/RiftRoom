/*
 * Privacy settings of an account (PROF-3, Stage 6.1). Plain TypeScript (L1, L2).
 */

export type MessagePolicy = 'everyone' | 'friends';
export type InvitePolicy = 'friends' | 'nobody';
export type PresenceVisibility = 'friends' | 'nobody';

export interface PrivacySettings {
  /** Who may write to the user. */
  readonly whoCanMessage: MessagePolicy;
  /** Who may invite the user into a room. */
  readonly whoCanInvite: InvitePolicy;
  /** Who sees whether the user is online. */
  readonly presenceVisibility: PresenceVisibility;
}

/**
 * Safe defaults (SECURITY §1.5): messages only from friends, room invitations only from friends, presence only to
 * friends. The same values are the column defaults of users.privacy. A user without a privacy row — every user
 * created before Stage 6.1 — has exactly these settings.
 */
export const DEFAULT_PRIVACY: PrivacySettings = Object.freeze({
  whoCanMessage: 'friends',
  whoCanInvite: 'friends',
  presenceVisibility: 'friends',
});

/** The settings in force: the stored ones, or the defaults when none were ever stored. */
export function effectivePrivacy(stored: PrivacySettings | null): PrivacySettings {
  return stored ?? DEFAULT_PRIVACY;
}
