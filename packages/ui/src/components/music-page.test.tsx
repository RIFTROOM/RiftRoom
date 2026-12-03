import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MusicPage, type MusicPageLabels } from './music/MusicPage';
import type { MusicTrackItem } from './music/MusicWidget';
import { NowPlaying } from './music/NowPlaying';

const labels: MusicPageLabels = {
  title: 'Музика',
  expand: 'Відкрити музику',
  collapse: 'Згорнути музику',
  nowPlaying: 'Зараз грає',
  nothingPlaying: 'Нічого не грає',
  nothingPlayingHint: 'Оберіть трек',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до вподобаного',
  shuffle: 'Перемішати',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  upNext: 'Далі в черзі',
  unavailable: 'незабаром',
  page: 'Сторінка музики',
  queueEmpty: 'Черга порожня',
  library: 'Бібліотека',
  liked: 'Вподобане',
  likedEmpty: 'Нічого не вподобано',
  libraryNote: 'Плейлисти — незабаром',
};

const track: MusicTrackItem = { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' };
const queue: MusicTrackItem[] = [
  { id: 'q2', title: 'Northern Lights', artist: 'Glasshouse', durationLabel: '4:05' },
  { id: 'q3', title: 'Low Tide', artist: 'Mareva', durationLabel: '3:48' },
];

describe('MusicPage — the Music section', () => {
  it('page heading, now playing, honest transport (prev / next "незабаром"), queue and the library shelf', async () => {
    const user = userEvent.setup();
    const onPlayPause = vi.fn();
    const onToggleLike = vi.fn();
    const onCollapse = vi.fn();
    render(
      <MusicPage labels={labels} track={track} isPlaying progress={44} positionLabel="2:48" liked queue={queue} likedTracks={[track]} onPlayPause={onPlayPause} onToggleLike={onToggleLike} onCollapse={onCollapse} />,
    );
    const page = screen.getByRole('region', { name: 'Музика' });
    expect(within(page).getByRole('heading', { level: 2, name: 'Музика' })).toBeTruthy();
    expect(within(page).getByRole('heading', { level: 3, name: 'Midnight Echo' })).toBeTruthy();
    await user.click(within(page).getByRole('button', { name: 'Пауза' }));
    expect(onPlayPause).toHaveBeenCalledOnce();
    const like = within(page).getByRole('button', { name: 'Додати до вподобаного' });
    expect(like.getAttribute('aria-pressed')).toBe('true');
    await user.click(like);
    expect(onToggleLike).toHaveBeenCalledOnce();
    for (const name of ['Попередній трек — незабаром', 'Наступний трек — незабаром']) expect((within(page).getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(page).getByRole('slider', { name: 'Позиція відтворення' }).getAttribute('aria-valuetext')).toBe('2:48 з 6:21');
    expect(within(page).getByRole('list', { name: 'Далі в черзі' }).textContent).toContain('Northern Lights');
    expect(within(page).getByRole('heading', { level: 3, name: 'Бібліотека' })).toBeTruthy();
    expect(within(page).getByRole('list', { name: 'Вподобане' }).textContent).toContain('Midnight Echo');
    await user.click(within(page).getByRole('button', { name: 'Згорнути музику' }));
    expect(onCollapse).toHaveBeenCalledOnce();
  });

  it('nothing playing: a hint, disabled play, empty shelves', () => {
    render(<MusicPage labels={labels} track={null} onPlayPause={vi.fn()} />);
    expect(screen.getByText('Оберіть трек')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Відтворити' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Черга порожня')).toBeTruthy();
    expect(screen.getByText('Нічого не вподобано')).toBeTruthy();
  });
});

describe('NowPlaying — compact, in the context panel', () => {
  it('heading, track, like, play / pause, read-only progress and a way to the Music page — no queue, no transport row', async () => {
    const user = userEvent.setup();
    const onPlayPause = vi.fn();
    const onOpen = vi.fn();
    render(<NowPlaying labels={labels} track={track} progress={44} positionLabel="2:48" onPlayPause={onPlayPause} onToggleLike={vi.fn()} onOpen={onOpen} />);
    const region = screen.getByRole('region', { name: 'Зараз грає' });
    expect(within(region).getByText('Midnight Echo')).toBeTruthy();
    const bar = within(region).getByRole('progressbar', { name: 'Позиція відтворення' });
    expect((bar as HTMLProgressElement).value).toBe(44);
    expect(bar.getAttribute('aria-valuetext')).toBe('2:48 з 6:21');
    await user.click(within(region).getByRole('button', { name: 'Відтворити' }));
    expect(onPlayPause).toHaveBeenCalledOnce();
    await user.click(within(region).getByRole('button', { name: 'Відкрити музику' }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect(within(region).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Відкрити музику', 'Додати до вподобаного', 'Відтворити']);
    expect(within(region).queryByRole('list')).toBeNull();
  });

  it('nothing playing: the hint, play disabled, no progress', () => {
    render(<NowPlaying labels={labels} track={null} onPlayPause={vi.fn()} />);
    expect(screen.getByText('Оберіть трек')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Відтворити' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});
