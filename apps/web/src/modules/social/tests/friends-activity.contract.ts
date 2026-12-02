import { describe, expect, it } from 'vitest';
import type { FriendsActivityPort } from '../application/ports/friends-activity.port';
import { createFriendActivity } from '../domain/friends';

/** Contract of FriendsActivityPort — the demo adapter today, the Social backend later (rule F9d). */
export function describeFriendsActivityContract(name: string, create: () => FriendsActivityPort) {
  describe(`FriendsActivityPort contract — ${name}`, () => {
    it('every entry is a valid domain FriendActivity; ids are unique', async () => {
      const friends = await create().listActivity();
      expect(new Set(friends.map((friend) => friend.id)).size).toBe(friends.length);
      for (const friend of friends) expect(createFriendActivity(structuredClone(friend)).ok).toBe(true);
    });

    it('returns copies: mutating a result does not change the next answer', async () => {
      const api = create();
      const first = (await api.listActivity()) as unknown as { name: string }[];
      const original = first[0]?.name;
      if (first[0]) first[0].name = 'changed';
      expect((await api.listActivity())[0]?.name).toBe(original);
    });
  });
}
