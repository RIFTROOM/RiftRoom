import type { FriendsActivityPort } from '../../application/ports/friends-activity.port';
import { createFriendActivity, type FriendActivity, type Presence, type FriendStatus } from '../../domain/friends';
import type { DemoSong } from './demo-song';

const listeningTo = (song: DemoSong | undefined): FriendStatus => (song ? { kind: 'listening', title: song.title, artist: song.artist } : { kind: 'idle' });

// Demonstration statuses (MVP.md §4): a fixed snapshot, labelled as demo in the UI — not real presence. What friends
// listen to is from the library of the app; without one they are just around.
const demoFriends = (songs: readonly DemoSong[]): readonly { id: string; name: string; presence: Presence; status: FriendStatus }[] => [
  { id: 'f1', name: 'Марія Шевчук', presence: 'online', status: listeningTo(songs[0]) },
  { id: 'f2', name: 'Ірина Бондар', presence: 'online', status: { kind: 'in-room', roomName: 'Нічна кімната', participants: 6 } },
  { id: 'f3', name: 'Данило Кравець', presence: 'away', status: listeningTo(songs[1]) },
  { id: 'f4', name: 'Олексій Коваль', presence: 'offline', status: { kind: 'idle' } },
];

/** Demo FriendsActivityPort: one in-memory snapshot, validated through the domain; fresh copies. */
export function createDemoFriendsActivity({ songs = async () => [] }: { songs?: () => Promise<readonly DemoSong[]> } = {}): FriendsActivityPort {
  return {
    listActivity: async () => {
      const friends: FriendActivity[] = [];
      for (const raw of demoFriends(await songs())) {
        const friend = createFriendActivity(raw);
        if (!friend.ok) throw new Error(`Demo friends data: invalid friend ${raw.id} (${friend.error}).`);
        friends.push(friend.value);
      }
      return structuredClone(friends);
    },
  };
}
