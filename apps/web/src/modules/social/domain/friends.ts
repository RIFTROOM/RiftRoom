import { fail, ok, type Result } from './result';

/*
 * What friends are up to, for the compact Friends Activity list (D-15 Social Feed, part 2/3). A
 * snapshot from an adapter — not realtime presence: the demo says so in the UI, and there is no
 * polling or socket behind it.
 */
export type FriendId = string & { readonly __brand: 'FriendId' };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export type Presence = 'online' | 'away' | 'offline';

export type FriendStatus =
  | { readonly kind: 'listening'; readonly title: string; readonly artist: string }
  | { readonly kind: 'in-room'; readonly roomName: string; readonly participants: number }
  | { readonly kind: 'idle' };

export interface FriendActivity {
  readonly id: FriendId;
  readonly name: string;
  readonly presence: Presence;
  readonly status: FriendStatus;
}

export type FriendActivityError = 'invalid-friend-id' | 'empty-name' | 'invalid-status';

export function createFriendActivity(input: { id: string; name: string; presence: Presence; status: FriendStatus }): Result<FriendActivity, FriendActivityError> {
  if (!ID.test(input.id)) return fail('invalid-friend-id');
  const name = input.name.trim();
  if (name === '') return fail('empty-name');
  // Offline friends do nothing "now"; a room needs a name and at least the friend in it.
  if (input.presence === 'offline' && input.status.kind !== 'idle') return fail('invalid-status');
  if (input.status.kind === 'in-room' && (input.status.roomName.trim() === '' || !Number.isInteger(input.status.participants) || input.status.participants < 1)) {
    return fail('invalid-status');
  }
  return ok({ id: input.id as FriendId, name, presence: input.presence, status: input.status });
}

const RANK: Record<Presence, number> = { online: 0, away: 1, offline: 2 };
const STATUS_RANK: Record<FriendStatus['kind'], number> = { 'in-room': 0, listening: 1, idle: 2 };

/** Who to show first: in a room, then listening, online before away before offline; stable by name. */
export function byActivity(friends: readonly FriendActivity[]): readonly FriendActivity[] {
  return friends.toSorted(
    (a, b) => RANK[a.presence] - RANK[b.presence] || STATUS_RANK[a.status.kind] - STATUS_RANK[b.status.kind] || a.name.localeCompare(b.name, 'uk'),
  );
}
