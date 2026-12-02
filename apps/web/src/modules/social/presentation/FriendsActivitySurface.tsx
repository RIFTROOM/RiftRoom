import { useStore } from 'zustand';
import { FriendsActivity, type FriendActivityItem } from '@riftroom/ui';
import { byActivity, type FriendActivity } from '../domain/friends';
import { friendsLabels, participantsLabel } from './copy';
import { useSocialModule } from './context';
import { initialsOf } from './initials';

function statusLabel(friend: FriendActivity): string {
  switch (friend.status.kind) {
    case 'listening':
      return `Слухає ${friend.status.title} · ${friend.status.artist}`;
    case 'in-room':
      return `У кімнаті «${friend.status.roomName}» · ${participantsLabel(friend.status.participants)}`;
    case 'idle':
      return friend.presence === 'offline' ? 'Не в мережі' : 'Нічого не слухає';
  }
}

const toItem = (friend: FriendActivity): FriendActivityItem => ({
  id: friend.id,
  name: friend.name,
  initials: initialsOf(friend.name),
  presence: friend.presence,
  statusLabel: statusLabel(friend),
  inRoom: friend.status.kind === 'in-room',
  listening: friend.status.kind === 'listening',
});

/**
 * Friends Activity in the context panel (D-15): a demo snapshot from the Social module, labelled as such
 * — no realtime presence, no polling. Shares the panel with Now Playing.
 */
export function FriendsActivitySurface({ variant = 'panel', headingLevel = 2 }: { variant?: 'panel' | 'strip'; headingLevel?: 2 | 3 }) {
  const { friends } = useSocialModule();
  const list = useStore(friends.store, (state) => state.friends);
  const status = useStore(friends.store, (state) => state.status);
  return (
    <FriendsActivity
      labels={friendsLabels} friends={byActivity(list).map(toItem)} status={status === 'ready' || status === 'error' ? status : 'loading'}
      variant={variant}
      headingLevel={headingLevel}
    />
  );
}
