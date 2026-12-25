import { describe, expect, it } from 'vitest';
import { createDemoFriendsActivity } from '../infrastructure/demo';
import { describeFriendsActivityContract } from './friends-activity.contract';

describeFriendsActivityContract('demo adapter', () => createDemoFriendsActivity());

describe('demo friends data', () => {
  it('covers every state the list shows: listening, in a room, away, offline', async () => {
    const friends = await createDemoFriendsActivity({ songs: async () => [{ title: 'Перша', artist: 'Suno', durationMs: 1 }, { title: 'Друга', artist: 'Suno', durationMs: 1 }] }).listActivity();
    expect(friends.map((friend) => friend.status.kind).toSorted()).toEqual(['idle', 'in-room', 'listening', 'listening']);
    expect(new Set(friends.map((friend) => friend.presence))).toEqual(new Set(['online', 'away', 'offline']));
  });
});
