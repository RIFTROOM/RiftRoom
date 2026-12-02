import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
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
