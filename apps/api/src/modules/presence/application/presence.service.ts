import { Inject, Injectable } from '@nestjs/common';
import type { PresenceConnection, PresencePolicy, PresenceStatus } from '../domain/presence.js';
import type { PresenceFacade } from './facade/presence.facade.js';
import { PRESENCE_AUDIENCE, type PresenceAudience } from './ports/presence-audience.port.js';
import { PRESENCE_NOTIFIER, type PresenceNotifier } from './ports/presence-notifier.port.js';
import { PRESENCE_STORE, type PresenceStore } from './ports/presence-store.port.js';
import { PRESENCE_POLICY, PRESENCE_TIME, type PresenceTime } from './ports/presence-time.port.js';

/** Accounts settled per sweep. */
const SWEEP_BATCH = 200;

/**
 * Presence use cases (Stage 7.4). Called by the realtime inbound adapter for this instance's sockets; every transition
 * (offline → online, online → offline after the grace period) is told to the account's audience — nobody until Stage 9.
 */
@Injectable()
export class PresenceService implements PresenceFacade {
  constructor(
    @Inject(PRESENCE_STORE) private readonly store: PresenceStore,
    @Inject(PRESENCE_AUDIENCE) private readonly audience: PresenceAudience,
    @Inject(PRESENCE_NOTIFIER) private readonly notifier: PresenceNotifier,
    @Inject(PRESENCE_TIME) private readonly time: PresenceTime,
    @Inject(PRESENCE_POLICY) private readonly policy: PresencePolicy,
  ) {}

  async connected(connection: PresenceConnection): Promise<void> {
    const now = this.time.nowMs();
    if (await this.store.connect(connection, this.lease(now))) await this.tell(connection.userId, 'online', now);
  }

  async disconnected(connection: PresenceConnection): Promise<void> {
    await this.store.disconnect(connection, this.time.nowMs(), this.policy.offlineGraceMs);
  }

  /** Renews this instance's connections; an account a sweep had already given up on comes back online. */
  async heartbeat(connections: readonly PresenceConnection[]): Promise<void> {
    if (connections.length === 0) return;
    const now = this.time.nowMs();
    const back = await this.store.renew(connections, this.lease(now));
    for (const userId of back) await this.tell(userId, 'online', now);
  }

  /** Takes offline the accounts whose grace (or last lease) ran out. Any instance may run it; each change is told once. */
  async sweep(): Promise<void> {
    const now = this.time.nowMs();
    const offline = await this.store.sweep(now, SWEEP_BATCH, this.policy.offlineGraceMs);
    for (const userId of offline) await this.tell(userId, 'offline', now);
  }

  async isOnline(userIds: readonly string[]): Promise<ReadonlyMap<string, boolean>> {
    const unique = [...new Set(userIds)];
    const online = unique.length === 0 ? new Set<string>() : await this.store.onlineAmong(unique);
    return new Map(unique.map((id) => [id, online.has(id)]));
  }

  private lease(now: number) {
    return { now, leaseUntil: now + this.policy.leaseMs, graceMs: this.policy.offlineGraceMs };
  }

  private async tell(userId: string, status: PresenceStatus, at: number): Promise<void> {
    const recipients = (await this.audience.audienceOf(userId)).filter((id) => id !== userId);
    if (recipients.length > 0) this.notifier.notify(recipients, { userId, status, at });
  }
}
