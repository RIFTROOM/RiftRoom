import { describe, expect, it } from 'vitest';
import type { PresenceLease, PresenceStore } from '../application/ports/presence-store.port.js';
import { PresenceService } from '../application/presence.service.js';
import type { PresenceChange, PresenceConnection } from '../domain/presence.js';
import { NoAudienceYet } from '../infrastructure/realtime/realtime-presence.js';

const POLICY = { offlineGraceMs: 1_000, leaseMs: 5_000, heartbeatMs: 2_000, sweepMs: 500 };
const SUBJECT = 'subject';

/** A scripted store: the test says what Redis would answer and reads what was asked. */
function scriptedStore() {
  const calls: { op: string; args: unknown[] }[] = [];
  const answers = { connect: true, renew: [] as string[], sweep: [] as string[], online: new Set<string>() };
  const store: PresenceStore = {
    connect: (connection: PresenceConnection, lease: PresenceLease) => (calls.push({ op: 'connect', args: [connection, lease] }), Promise.resolve(answers.connect)),
    renew: (connections, lease) => (calls.push({ op: 'renew', args: [connections, lease] }), Promise.resolve(answers.renew)),
    disconnect: (connection, now, grace) => (calls.push({ op: 'disconnect', args: [connection, now, grace] }), Promise.resolve()),
    sweep: (now, limit, grace) => (calls.push({ op: 'sweep', args: [now, limit, grace] }), Promise.resolve(answers.sweep)),
    onlineAmong: (ids) => (calls.push({ op: 'onlineAmong', args: [ids] }), Promise.resolve(answers.online)),
  };
  return { store, calls, answers };
}

function setup(audience: (userId: string) => readonly string[] = () => ['watcher']) {
  const { store, calls, answers } = scriptedStore();
  const told: { recipients: readonly string[]; change: PresenceChange }[] = [];
  const service = new PresenceService(
    store,
    { audienceOf: (userId) => Promise.resolve(audience(userId)) },
    { notify: (recipients, change) => void told.push({ recipients, change }) },
    { nowMs: () => 10_000 },
    POLICY,
  );
  return { service, calls, answers, told };
}

const connection = { userId: SUBJECT, connectionId: 'socket-1' };

describe('PresenceService (Stage 7.4)', () => {
  it('a first connection makes the account online: the lease and the grace go to the store, the audience is told', async () => {
    const { service, calls, told } = setup();
    await service.connected(connection);
    expect(calls).toEqual([{ op: 'connect', args: [connection, { now: 10_000, leaseUntil: 15_000, graceMs: 1_000 }] }]);
    expect(told).toEqual([{ recipients: ['watcher'], change: { userId: SUBJECT, status: 'online', at: 10_000 } }]);
  });

  it('another tab, or a reconnect within the grace: nothing is told', async () => {
    const { service, answers, told } = setup();
    answers.connect = false;
    await service.connected(connection);
    expect(told).toEqual([]);
  });

  it('a disconnect only starts the grace; the sweep reports offline', async () => {
    const { service, calls, answers, told } = setup();
    await service.disconnected(connection);
    expect(calls).toEqual([{ op: 'disconnect', args: [connection, 10_000, 1_000] }]);
    expect(told).toEqual([]);
    answers.sweep = [SUBJECT];
    await service.sweep();
    expect(told).toEqual([{ recipients: ['watcher'], change: { userId: SUBJECT, status: 'offline', at: 10_000 } }]);
  });

  it('a heartbeat that brings an account back after a sweep tells online again', async () => {
    const { service, answers, told } = setup();
    await service.heartbeat([]);
    answers.renew = [SUBJECT];
    await service.heartbeat([connection]);
    expect(told.map(({ change }) => change.status)).toEqual(['online']);
  });

  it('nobody in the audience (before Stage 9: NoAudienceYet) — nothing leaves the server; never the subject itself', async () => {
    const quiet = setup(() => []);
    await quiet.service.connected(connection);
    expect(quiet.told).toEqual([]);
    expect(await new NoAudienceYet().audienceOf()).toEqual([]);
    const self = setup(() => [SUBJECT]);
    await self.service.connected(connection);
    expect(self.told).toEqual([]);
  });

  it('isOnline answers every asked id once, from the store', async () => {
    const { service, answers, calls } = setup();
    answers.online = new Set(['a']);
    const result = await service.isOnline(['a', 'b', 'a']);
    expect([...result]).toEqual([
      ['a', true],
      ['b', false],
    ]);
    expect(calls).toEqual([{ op: 'onlineAmong', args: [['a', 'b']] }]);
    expect([...(await service.isOnline([]))]).toEqual([]);
  });
});
