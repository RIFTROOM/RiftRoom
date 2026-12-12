import { Inject, Injectable } from '@nestjs/common';
import { RealtimeHub } from '../../../../platform/realtime/realtime-hub.js';
import { ServerTime } from '../../../../platform/realtime/server-time.js';
import type { PresenceAudience } from '../../application/ports/presence-audience.port.js';
import type { PresenceNotifier } from '../../application/ports/presence-notifier.port.js';
import type { PresenceTime } from '../../application/ports/presence-time.port.js';
import type { PresenceChange } from '../../domain/presence.js';

/** `presence.changed` through the platform's RealtimeHub: the recipients' `user:{id}` rooms on every instance. */
@Injectable()
export class RealtimePresenceNotifier implements PresenceNotifier {
  constructor(@Inject(RealtimeHub) private readonly hub: RealtimeHub) {}

  notify(recipients: readonly string[], change: PresenceChange): void {
    this.hub.emitToUsers(recipients, 'presence.changed', change);
  }
}

/** Room time from the platform's ServerTime (aligned to Redis TIME). */
@Injectable()
export class ServerPresenceTime implements PresenceTime {
  constructor(@Inject(ServerTime) private readonly time: ServerTime) {}

  nowMs(): number {
    return this.time.now();
  }
}

/**
 * The audience until friendship exists (Stage 9, `social`): nobody. Presence is tracked, but no `presence.changed`
 * leaves the server — SECURITY §1: presence only to friends. Stage 9 replaces this with an adapter over SocialFacade.
 */
@Injectable()
export class NoAudienceYet implements PresenceAudience {
  audienceOf(): Promise<readonly string[]> {
    return Promise.resolve([]);
  }
}
