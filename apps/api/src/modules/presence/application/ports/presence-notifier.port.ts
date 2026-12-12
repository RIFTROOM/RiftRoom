import type { PresenceChange } from '../../domain/presence.js';

/** Delivers `presence.changed` to the sockets of these accounts, on every API instance. */
export interface PresenceNotifier {
  notify(recipients: readonly string[], change: PresenceChange): void;
}

export const PRESENCE_NOTIFIER = Symbol('PresenceNotifier');
