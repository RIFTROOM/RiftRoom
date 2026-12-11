import { Inject, Injectable } from '@nestjs/common';
import { RealtimeHub } from '../../../../platform/realtime/realtime-hub.js';
import type { SessionSockets } from '../../application/ports/session-sockets.port.js';

/** SessionSockets over the platform's RealtimeHub: `session.ended`, then disconnect in `session:{id}` on every instance. */
@Injectable()
export class RealtimeSessionSockets implements SessionSockets {
  constructor(@Inject(RealtimeHub) private readonly hub: RealtimeHub) {}

  disconnect(sessionIds: readonly string[]): Promise<void> {
    this.hub.disconnectSessions(sessionIds);
    return Promise.resolve();
  }
}
