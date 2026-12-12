import { fireEvent, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MusicPage, type MusicPageLabels } from './music/MusicPage';
import type { MusicLibraryList, MusicPagePlayer } from './music/MusicPlayerSections';
import { MusicMiniPlayer, type MusicTrackItem } from './music/MusicWidget';
import { NowPlaying } from './music/NowPlaying';

const labels: MusicPageLabels = {
  title: 'Музика', expand: 'Відкрити музику', collapse: 'Згорнути', nowPlaying: 'Зараз грає', nothingPlaying: 'Нічого не грає', nothingPlayingHint: 'Оберіть трек',
  play: 'Відтворити', pause: 'Пауза', previous: 'Попередній трек', next: 'Наступний трек', like: 'Додати до вподобаного', shuffle: 'Перемішати', repeat: 'Повтор',
  position: 'Позиція відтворення', positionValue: (position, duration) => `${position} з ${duration}`, upNext: 'Далі в черзі', unavailable: 'незабаром', page: 'Сторінка музики',
  queueEmpty: 'Черга порожня', library: 'Бібліотека', liked: 'Вподобане', likedEmpty: 'Нічого не вподобано', libraryNote: 'Плейлисти — незабаром',
};
const item = (id: string, title = `Трек ${id}`): MusicTrackItem => ({ id, title, artist: 'Synth', durationLabel: '0:30' });
const list = (change: Partial<MusicLibraryList> = {}): MusicLibraryList => ({ tracks: [], busy: false, hasMore: false, empty: 'Порожньо', onMore: vi.fn(), onRetry: vi.fn(), ...change });

const player = (change: Partial<MusicPagePlayer> = {}): MusicPagePlayer => ({
  labels: {
    volume: 'Гучність', mute: 'Вимкнути звук', unmute: 'Увімкнути звук', search: 'Пошук треків', catalogue: 'Треки', loading: 'Завантаження…', more: 'Показати ще', retry: 'Ще раз', clearQueue: 'Очистити чергу',
    likeTrack: (title) => `Вподобати: ${title}`, queueTrack: (title) => `В чергу: ${title}`, moveUp: (title) => `Вище: ${title}`, moveDown: (title) => `Нижче: ${title}`, removeFromQueue: (title) => `Прибрати: ${title}`,
  },
  volume: 60, onVolume: vi.fn(), seekStep: 2, onPlayEntry: vi.fn(), onRemoveEntry: vi.fn(), onMoveEntry: vi.fn(), onClearQueue: vi.fn(), query: '', onQuery: vi.fn(), resultsSummary: '',
  results: list(), liked: list(), onPlayTrack: vi.fn(), onQueueTrack: vi.fn(), onLikeTrack: vi.fn(),
  ...change,
});

function Queue() {
  const [queue, setQueue] = useState(['a', 'b', 'c'].map((id) => item(id)));
  const onMoveEntry = (id: string, step: 1 | -1) =>
    setQueue((before) => {
      const from = before.findIndex((entry) => entry.id === id);
      return before.toSpliced(from, 1).toSpliced(from + step, 0, before[from]!);
    });
  const onRemoveEntry = (id: string) => setQueue((before) => before.filter((entry) => entry.id !== id));
  return <MusicPage labels={labels} track={item('x')} queue={queue} player={player({ onMoveEntry, onRemoveEntry, onClearQueue: () => setQueue([]) })} />;
}

function Volume() {
  const [volume, setVolume] = useState(60);
  return <MusicPage labels={labels} track={null} player={player({ volume, onVolume: setVolume })} />;
}

const queueTitles = () => within(screen.getByRole('list', { name: 'Далі в черзі' })).getAllByRole('listitem').map((row) => /Трек (\w)/.exec(row.textContent)![1]).join('');

describe('MusicPage with a real player (Stage 8)', () => {
  it('search, the catalogue and "liked": play, like and queue by name', async () => {
    const user = userEvent.setup();
    const props = player({ results: list({ tracks: [{ ...item('a'), liked: false }, { ...item('b'), liked: true }], hasMore: true }) });
    render(<MusicPage labels={labels} track={null} player={props} />);
    await user.type(screen.getByRole('searchbox', { name: 'Пошук треків' }), 'д');
    expect(props.onQuery).toHaveBeenCalledWith('д');
    const results = screen.getByRole('list', { name: 'Треки' });
    await user.click(within(results).getByRole('button', { name: /^Відтворити: Трек a Synth/ }));
    expect(props.onPlayTrack).toHaveBeenCalledWith('a');
    expect(within(results).getByRole('button', { name: 'Вподобати: Трек b' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(within(results).getByRole('button', { name: 'Вподобати: Трек a' }));
    expect(props.onLikeTrack).toHaveBeenCalledWith('a');
    await user.click(within(results).getByRole('button', { name: 'В чергу: Трек b' }));
    expect(props.onQueueTrack).toHaveBeenCalledWith('b');
    await user.click(screen.getByRole('button', { name: 'Показати ще' }));
    expect(props.results.onMore).toHaveBeenCalledOnce();
    // Nothing of the demo's "soon": no note, and "next" without a next track is only disabled.
    expect((screen.getByRole('button', { name: 'Наступний трек' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('Плейлисти — незабаром')).toBeNull();
  });

  it('a failed list says so and can be retried; a guest sees how to get a library', async () => {
    const user = userEvent.setup();
    const props = player({ results: list({ error: 'Не вдалося' }) });
    const { rerender } = render(<MusicPage labels={labels} track={null} player={props} />);
    expect(screen.getByRole('alert').textContent).toContain('Не вдалося');
    await user.click(screen.getByRole('button', { name: 'Ще раз' }));
    expect(props.results.onRetry).toHaveBeenCalledOnce();
    rerender(<MusicPage labels={labels} track={null} player={player({ locked: 'Увійдіть в акаунт' })} />);
    expect(screen.getByText('Увійдіть в акаунт')).toBeTruthy();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('the queue: order, removal, clearing — and the keyboard focus is never lost', async () => {
    const user = userEvent.setup();
    render(<Queue />);
    expect((screen.getByRole('button', { name: 'Вище: Трек a' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Вище: Трек c' }));
    expect(queueTitles()).toBe('acb');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Вище: Трек c' }));
    await user.keyboard('{Enter}');
    expect(queueTitles()).toBe('cab');
    // At the top "up" is disabled: the focus goes to "down" of the same track.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Нижче: Трек c' }));
    await user.click(screen.getByRole('button', { name: 'Прибрати: Трек a' }));
    expect(queueTitles()).toBe('cb');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Прибрати: Трек b' }));
    await user.click(screen.getByRole('button', { name: 'Очистити чергу' }));
    expect(screen.getByText('Черга порожня')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Далі в черзі' }));
  });

  it('the keyboard seeks by the given step; one seek per press', () => {
    const onSeek = vi.fn();
    render(<MusicPage labels={labels} track={item('x')} progress={50} onSeek={onSeek} player={player()} />);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Позиція відтворення' }), { key: 'ArrowRight' });
    expect(onSeek.mock.calls).toEqual([[52]]);
  });

  it('mute remembers the volume', async () => {
    const user = userEvent.setup();
    render(<Volume />);
    await user.click(screen.getByRole('button', { name: 'Вимкнути звук' }));
    expect(screen.getByRole('slider', { name: 'Гучність' }).getAttribute('aria-valuenow')).toBe('0');
    await user.click(screen.getByRole('button', { name: 'Увімкнути звук' }));
    expect(screen.getByRole('slider', { name: 'Гучність' }).getAttribute('aria-valuenow')).toBe('60');
  });

  it('why there is no sound is said on every view; the credit of the licence is shown', () => {
    const notice = 'Натисніть «Відтворити».';
    const track = { ...item('x'), attribution: 'Synth, CC BY 4.0' };
    const views = [
      <MusicPage key="page" labels={labels} track={track} notice={notice} player={player()} />,
      <NowPlaying key="dock" labels={labels} track={track} notice={notice} />,
      <MusicMiniPlayer key="mini" label="Міні-плеєр" labels={labels} track={track} notice={notice} />,
    ];
    for (const view of views) {
      const { unmount } = render(view);
      expect(screen.getByRole('alert').textContent).toBe(notice);
      unmount();
    }
    render(<MusicPage labels={labels} track={track} statusLabel="Завантаження…" player={player()} />);
    expect(screen.getByText('Synth, CC BY 4.0')).toBeTruthy();
    expect(screen.getAllByText('Завантаження…')).toHaveLength(1);
  });
});
