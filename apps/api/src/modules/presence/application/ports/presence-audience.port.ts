/**
 * Who may see an account's presence (SECURITY §1: presence only to friends; PRODUCT PROF-3: or to nobody). Friendship
 * arrives with Stage 9 (`social`): until then the only implementation answers "nobody", so no presence leaves the server.
 */
export interface PresenceAudience {
  audienceOf(userId: string): Promise<readonly string[]>;
}

export const PRESENCE_AUDIENCE = Symbol('PresenceAudience');
