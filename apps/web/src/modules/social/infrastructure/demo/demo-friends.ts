import type { FriendsActivityPort } from '../../application/ports/friends-activity.port';
import { createFriendActivity, type FriendActivity, type Presence, type FriendStatus } from '../../domain/friends';

// Demonstration statuses (MVP.md §4): a fixed snapshot, labelled as demo in the UI — not real presence.
const DEMO_FRIENDS: readonly { id: string; name: string; presence: Presence; status: FriendStatus }[] = [
  { id: 'f1', name: 'Марія Шевчук', presence: 'online', status: { kind: 'listening', title: 'Midnight Echo', artist: 'Ambient Session' } },
  { id: 'f2', name: 'Ірина Бондар', presence: 'online', status: { kind: 'in-room', roomName: 'Нічна кімната', participants: 6 } },
  { id: 'f3', name: 'Данило Кравець', presence: 'away', status: { kind: 'listening', title: 'Low Tide', artist: 'Mareva' } },
  { id: 'f4', name: 'Олексій Коваль', presence: 'offline', status: { kind: 'idle' } },
];

/** Demo FriendsActivityPort: one in-memory snapshot, validated through the domain; fresh copies. */
export function createDemoFriendsActivity(): FriendsActivityPort {
  return {
    listActivity: async () => {
      const friends: FriendActivity[] = [];
      for (const raw of DEMO_FRIENDS) {
        const friend = createFriendActivity(raw);
        if (!friend.ok) throw new Error(`Demo friends data: invalid friend ${raw.id} (${friend.error}).`);
        friends.push(friend.value);
      }
      return structuredClone(friends);
    },
  };
}
