import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FriendsActivity, type FriendActivityItem, type FriendsActivityLabels } from './feed/FriendsActivity';

const labels: FriendsActivityLabels = {
  title: 'Друзі зараз',
  note: 'Демо-статуси, не в реальному часі',
  presence: { online: 'у мережі', away: 'на паузі', offline: 'не в мережі' },
  inRoom: 'У кімнаті прослуховування',
  loading: 'Завантаження…',
  error: 'Помилка',
  empty: 'Поки нікого.',
};

const friends: FriendActivityItem[] = [
  { id: 'f2', name: 'Ірина Бондар', initials: 'ІБ', presence: 'online', statusLabel: 'У кімнаті «Нічна кімната» · 6 учасників', inRoom: true, listening: false },
  { id: 'f1', name: 'Марія', initials: 'М', presence: 'online', statusLabel: 'Слухає Midnight Echo', inRoom: false, listening: true },
  { id: 'f4', name: 'Олексій', initials: 'О', presence: 'offline', statusLabel: 'Не в мережі', inRoom: false, listening: false },
];

describe('FriendsActivity', () => {
  it('a titled section, honest about demo data, with friend, presence (as text), activity and the room indicator', () => {
    render(<FriendsActivity labels={labels} friends={friends} />);
    const section = screen.getByRole('region', { name: 'Друзі зараз' });
    expect(within(section).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeTruthy();
    expect(within(section).getByText('Демо-статуси, не в реальному часі')).toBeTruthy();
    const items = within(section).getAllByRole('listitem');
    expect(items.map((item) => item.dataset.presence)).toEqual(['online', 'online', 'offline']);
    expect(items[0]?.textContent).toContain('Ірина Бондар, у мережі');
    expect(within(items[0] as HTMLElement).getByText('У кімнаті прослуховування')).toBeTruthy();
    expect(within(items[1] as HTMLElement).queryByText('У кімнаті прослуховування')).toBeNull();
    expect(items[2]?.textContent).toContain('не в мережі');
    // No controls: presence is information, not a fake "join".
    expect(within(section).queryAllByRole('button')).toHaveLength(0);
  });

  it('the strip variant (no context panel) uses a level-3 heading', () => {
    render(<FriendsActivity labels={labels} friends={friends} variant="strip" headingLevel={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeTruthy();
    expect(screen.getByRole('region').dataset.variant).toBe('strip');
  });

  it('loading, error and empty states', () => {
    const { rerender } = render(<FriendsActivity labels={labels} friends={[]} status="loading" />);
    expect(screen.getByText('Завантаження…')).toBeTruthy();
    rerender(<FriendsActivity labels={labels} friends={[]} status="error" />);
    expect(screen.getByText('Помилка')).toBeTruthy();
    rerender(<FriendsActivity labels={labels} friends={[]} />);
    expect(screen.getByText('Поки нікого.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
