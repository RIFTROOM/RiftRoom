/** Room time in epoch milliseconds — the same on every instance (aligned to Redis TIME), so leases compare across them. */
export interface PresenceTime {
  nowMs(): number;
}

export const PRESENCE_TIME = Symbol('PresenceTime');

/** The PresencePolicy in use (tests shorten it). */
export const PRESENCE_POLICY = Symbol('PresencePolicy');
