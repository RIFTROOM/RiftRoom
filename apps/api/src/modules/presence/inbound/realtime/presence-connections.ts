import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { RealtimeHub, type RealtimeConnection } from '../../../../platform/realtime/realtime-hub.js';
import { EVENT_LOG, type EventLog } from '../../../../shared/event-log.js';
import { PRESENCE_POLICY } from '../../application/ports/presence-time.port.js';
import { PresenceService } from '../../application/presence.service.js';
import type { PresenceConnection, PresencePolicy } from '../../domain/presence.js';

/**
 * The realtime side of presence on THIS instance: every authenticated socket that joins or leaves (RealtimeHub), a
 * heartbeat renewing the leases of the sockets held here, and a periodic sweep that takes offline the accounts whose
 * grace or lease ran out (every instance sweeps; the store lets exactly one report each change). Failures are logged by
 * name only and retried by the next heartbeat or sweep.
 */
@Injectable()
export class PresenceConnections implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly local = new Map<string, PresenceConnection>();
  private readonly timers: NodeJS.Timeout[] = [];
  private unsubscribe: (() => void) | null = null;

  constructor(
    @Inject(RealtimeHub) private readonly hub: RealtimeHub,
    @Inject(PresenceService) private readonly presence: PresenceService,
    @Inject(PRESENCE_POLICY) private readonly policy: PresencePolicy,
    @Inject(EVENT_LOG) private readonly log: EventLog,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.hub.onConnection({
      connected: (connection) => this.connected(connection),
      disconnected: (connection) => this.disconnected(connection),
    });
    this.every(this.policy.heartbeatMs, () => this.presence.heartbeat([...this.local.values()]), 'presence.heartbeat_failed');
    this.every(this.policy.sweepMs, () => this.presence.sweep(), 'presence.sweep_failed');
  }

  onApplicationShutdown(): void {
    this.unsubscribe?.();
    for (const timer of this.timers.splice(0)) clearInterval(timer);
    this.local.clear();
  }

  private async connected({ socketId, userId }: RealtimeConnection): Promise<void> {
    const connection = { userId, connectionId: socketId };
    this.local.set(socketId, connection);
    await this.presence.connected(connection);
  }

  private async disconnected({ socketId, userId }: RealtimeConnection): Promise<void> {
    this.local.delete(socketId);
    await this.presence.disconnected({ userId, connectionId: socketId });
  }

  private every(ms: number, task: () => Promise<void>, failure: string): void {
    const timer = setInterval(() => void task().catch(() => this.log.warn(failure)), ms);
    timer.unref();
    this.timers.push(timer);
  }
}
