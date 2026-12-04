import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FeedWidget, type FeedPostItem, type FeedWidgetLabels } from './feed/FeedWidget';
import { WorkspaceStage } from './workspace/WorkspaceStage';

const labels: FeedWidgetLabels = {
  title: 'Головна',
  subtitle: 'Музика, друзі й усе, що відбувається навколо.',
  posts: 'Стрічка',
  loading: 'Завантаження…',
  error: 'Помилка',
  retry: 'Ще раз',
  empty: 'Порожньо',
  track: 'Трек',
  recommendation: 'Рекомендація',
  like: (n) => `Подобається: ${n}`,
  comments: (n) => `Коментарі: ${n}`,
  share: 'Поділитися',
  unavailable: 'незабаром',
  local: 'лише на цьому пристрої',
  listen: (title) => `Слухати «${title}»`,
  listeningSession: 'Кімната прослуховування',
  host: (name) => `Веде ${name}`,
  openRoom: 'Переглянути кімнату',
  menu: { open: (author) => `Дії з постом: ${author}`, hide: 'Сховати пост', delete: 'Видалити пост', copyLink: 'Копіювати посилання', report: 'Поскаржитися' },
  hiddenNotice: 'Пост приховано',
  undoHide: 'Повернути',
  announcements: { hidden: 'Пост приховано', restored: 'Пост повернуто', deleted: 'Пост видалено' },
};
const posts: FeedPostItem[] = [
  { id: 'p1', authorName: 'Марія', authorHandle: '@m', initials: 'М', publishedAt: '2026-11-26T10:00:00Z', publishedLabel: '2 години тому', text: 'Привіт', likeCount: 3, commentCount: 1, liked: false },
  {
    id: 'p2',
    authorName: 'Олексій',
    authorHandle: '@o',
    initials: 'О',
    publishedAt: '2026-11-26T09:00:00Z',
    publishedLabel: '3 години тому',
    attachment: { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' },
    likeCount: 0,
    commentCount: 0,
    liked: true,
  },
];

const base = (id: string): FeedPostItem => ({
  id,
  authorName: 'Гість',
  authorHandle: '@guest',
  initials: 'Г',
  publishedAt: '2026-11-26T11:00:00Z',
  publishedLabel: 'щойно',
  likeCount: 0,
  commentCount: 0,
  liked: false,
});

function HideHarness() {
  const [hidden, setHidden] = useState(false);
  return <FeedWidget labels={labels} posts={[{ ...(posts[0] as FeedPostItem), hidden }]} onHide={() => setHidden(true)} onUndoHide={() => setHidden(false)} />;
}

function DeleteHarness() {
  const [list, setList] = useState<FeedPostItem[]>([{ ...base('local-1'), local: true, text: 'Мій пост' }, posts[0] as FeedPostItem]);
  return <FeedWidget labels={labels} posts={list} onHide={() => {}} onDelete={(id) => setList((all) => all.filter((post) => post.id !== id))} />;
}

describe('FeedWidget — the Home page', () => {
  it('a page header (title + subtitle) and an ARIA feed of articles with author, time and content', () => {
    render(<FeedWidget labels={labels} posts={posts} />);
    const region = screen.getByRole('region', { name: 'Головна' });
    expect(within(region).getByRole('heading', { level: 2, name: 'Головна' })).toBeTruthy();
    expect(within(region).getByText(labels.subtitle)).toBeTruthy();
    const articles = within(within(region).getByRole('feed', { name: 'Стрічка' })).getAllByRole('article');
    expect(articles.map((a) => [a.getAttribute('aria-posinset'), a.getAttribute('aria-setsize')])).toEqual([
      ['1', '2'],
      ['2', '2'],
    ]);
    expect(within(articles[0] as HTMLElement).getByRole('heading', { level: 3, name: 'Марія' })).toBeTruthy();
    expect((articles[0] as HTMLElement).querySelector('time')?.getAttribute('dateTime')).toBe('2026-11-26T10:00:00Z');
    expect(within(articles[1] as HTMLElement).getByText('Midnight Echo')).toBeTruthy();
  });

  it('like is a toggle with a handler; comments and share are disabled and say "незабаром"', async () => {
    const user = userEvent.setup();
    const onToggleLike = vi.fn();
    render(<FeedWidget labels={labels} posts={posts} onToggleLike={onToggleLike} />);
    const [first, second] = screen.getAllByRole('article') as [HTMLElement, HTMLElement];
    await user.click(within(first).getByRole('button', { name: 'Подобається: 3' }));
    expect(onToggleLike).toHaveBeenCalledWith('p1');
    expect(within(second).getByRole('button', { name: 'Подобається: 0' }).getAttribute('aria-pressed')).toBe('true');
    expect((within(first).getByRole('button', { name: 'Коментарі: 1 — незабаром' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(first).getByRole('button', { name: 'Поділитися — незабаром' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a listening-room post shows room, host, participants and the track; "view room" is honestly unavailable', () => {
    const room: FeedPostItem = {
      ...base('p3'),
      attachment: { kind: 'listening-session', roomName: 'Нічна кімната', hostName: 'Ірина', participantsLabel: '6 учасників', track: { title: 'Northern Lights', artist: 'Glasshouse' } },
    };
    render(<FeedWidget labels={labels} posts={[room]} />);
    const card = screen.getByRole('article');
    for (const text of ['Кімната прослуховування', 'Нічна кімната', 'Northern Lights']) expect(within(card).getByText(text)).toBeTruthy();
    expect(within(card).getByText(/Веде Ірина/).textContent).toContain('6 учасників');
    const view = within(card).getByRole('button', { name: /Переглянути кімнату/ }) as HTMLButtonElement;
    expect(view.disabled).toBe(true);
    expect(view.textContent).toContain('незабаром');
    expect(within(card).queryByRole('button', { name: /Приєднатися/ })).toBeNull();
  });

  it('a local post carries the "only on this device" badge; a track offers "listen" as unavailable', () => {
    render(<FeedWidget labels={labels} posts={[{ ...base('local-1'), local: true, text: 'Мій пост' }, posts[1] as FeedPostItem]} />);
    const [mine, track] = screen.getAllByRole('article') as [HTMLElement, HTMLElement];
    expect(within(mine).getByText(/лише на цьому пристрої/)).toBeTruthy();
    expect(within(track).queryByText(/лише на цьому пристрої/)).toBeNull();
    expect((within(track).getByRole('button', { name: 'Слухати «Midnight Echo» — незабаром' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('the post menu: hide moves focus to "undo" and announces; undo returns focus to the menu button', async () => {
    const user = userEvent.setup();
    render(<HideHarness />);
    const trigger = screen.getByRole('button', { name: 'Дії з постом: Марія' });
    await user.click(trigger);
    const menu = screen.getByRole('menu');
    // Unavailable items are present, disabled and say so; "delete" is only for own local posts.
    for (const name of ['Копіювати посилання незабаром', 'Поскаржитися незабаром']) {
      expect(within(menu).getByRole('menuitem', { name }).getAttribute('aria-disabled')).toBe('true');
    }
    expect(within(menu).queryByRole('menuitem', { name: 'Видалити пост' })).toBeNull();
    await user.click(within(menu).getByRole('menuitem', { name: 'Сховати пост' }));
    const undo = screen.getByRole('button', { name: 'Повернути' });
    expect(document.activeElement).toBe(undo);
    expect(screen.getByRole('article').getAttribute('data-hidden')).toBe('');
    expect(screen.getByTestId('feed-announcer').textContent).toBe('Пост приховано');
    await user.click(undo);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Дії з постом: Марія' }));
    expect(screen.getByTestId('feed-announcer').textContent).toBe('Пост повернуто');
  });

  it('the menu opens from the keyboard and Escape returns focus to its button', async () => {
    const user = userEvent.setup();
    render(<FeedWidget labels={labels} posts={posts} onHide={vi.fn()} />);
    const trigger = screen.getByRole('button', { name: 'Дії з постом: Марія' });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('own local posts can be deleted; focus moves to the feed and it is announced', async () => {
    const user = userEvent.setup();
    render(<DeleteHarness />);
    await user.click(screen.getAllByRole('button', { name: /^Дії з постом/ })[0] as HTMLElement);
    await user.click(screen.getByRole('menuitem', { name: 'Видалити пост' }));
    await act(async () => {});
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole('feed'));
    expect(screen.getByTestId('feed-announcer').textContent).toBe('Пост видалено');
  });

  it('renders the composer and the aside between the header and the posts', () => {
    render(<FeedWidget labels={labels} posts={posts} composer={<p>композер</p>} aside={<p>друзі</p>} />);
    const order = [screen.getByRole('heading', { level: 2 }), screen.getByText('композер'), screen.getByText('друзі'), screen.getByRole('feed')];
    for (let i = 1; i < order.length; i += 1) {
      expect((order[i - 1] as Node).compareDocumentPosition(order[i] as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('without handlers no action pretends to work', () => {
    render(<FeedWidget labels={labels} posts={posts} />);
    for (const button of within(screen.getByRole('feed')).getAllByRole('button')) expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('loading, error (with retry) and empty states', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    const { rerender } = render(<FeedWidget labels={labels} posts={[]} status="loading" />);
    expect(screen.getByText('Завантаження…')).toBeTruthy();
    rerender(<FeedWidget labels={labels} posts={[]} status="error" onRetry={onRetry} />);
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Ще раз' }));
    expect(onRetry).toHaveBeenCalled();
    rerender(<FeedWidget labels={labels} posts={[]} />);
    expect(screen.getByText('Порожньо')).toBeTruthy();
    expect(screen.queryByRole('feed')).toBeNull();
  });
});

describe('WorkspaceStage home', () => {
  it('shows the home without a module (data-mode="home"); a module replaces it', () => {
    const { rerender } = render(<WorkspaceStage label="Головна область" home={<p>Стрічка</p>} />);
    expect(screen.getByRole('main').dataset.mode).toBe('home');
    expect(screen.getByText('Стрічка')).toBeTruthy();
    rerender(
      <WorkspaceStage label="Головна область" home={<p>Стрічка</p>}>
        <p>Чат</p>
      </WorkspaceStage>,
    );
    expect(screen.getByRole('main').dataset.mode).toBe('content');
    expect(screen.queryByText('Стрічка')).toBeNull();
  });
});
