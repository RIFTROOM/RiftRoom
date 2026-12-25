import { fireEvent, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MusicMiniPlayer, NowPlaying, PlayerBar, PlayerScrubber, type MusicTrackItem, type MusicWidgetLabels, type PlayerBarProps, type PlayerLabels } from '../index';

const base = {
  nothingPlaying: 'Нічого не грає',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до улюблених',
  shuffle: 'Випадковий порядок',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position: string, duration: string) => `${position} з ${duration}`,
};
const labels: MusicWidgetLabels = { ...base, title: 'Музика', expand: 'Відкрити музику', collapse: 'Згорнути музику', nowPlaying: 'Зараз грає', nothingPlayingHint: 'Оберіть трек', upNext: 'Далі в черзі' };
const playerLabels: PlayerLabels = { ...base, player: 'Плеєр', volume: 'Гучність', mute: 'Вимкнути звук', unmute: 'Увімкнути звук', lyrics: 'Текст', queue: 'Черга', sound: 'Звучання', expand: 'Зараз грає' };
const track: MusicTrackItem = { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21', attribution: 'Synth, CC BY 4.0' };

const bar = (change: Partial<PlayerBarProps> = {}) => {
  const props: PlayerBarProps = {
    labels: playerLabels, track, isPlaying: false, liked: false, shuffled: true, repeat: false, volume: 60, hasNext: false, scrubber: null, openPanel: 'queue',
    onTogglePlay: vi.fn(), onPrevious: vi.fn(), onNext: vi.fn(), onToggleLike: vi.fn(), onToggleShuffle: vi.fn(), onToggleRepeat: vi.fn(), onVolume: vi.fn(), onToggleMute: vi.fn(), onPanel: vi.fn(),
    ...change,
  };
  const { rerender } = render(<PlayerBar {...props} />);
  return { props, rerender };
};
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('PlayerBar', () => {
  it('every control calls the player; switches say whether they are on', async () => {
    const user = userEvent.setup();
    const { props } = bar({ hasNext: true });
    for (const name of ['Відтворити', 'Попередній трек', 'Наступний трек', 'Додати до улюблених', 'Випадковий порядок', 'Повтор', 'Вимкнути звук']) await user.click(button(name));
    for (const call of [props.onTogglePlay, props.onPrevious, props.onNext, props.onToggleLike, props.onToggleShuffle, props.onToggleRepeat, props.onToggleMute]) expect(call).toHaveBeenCalledOnce();
    expect([button('Випадковий порядок'), button('Повтор'), button('Черга')].map((control) => control.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'true']);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Гучність' }), { key: 'ArrowRight' });
    expect(props.onVolume).toHaveBeenCalledWith(61);
  });

  it('opens the text, the queue, the sound and the whole track', async () => {
    const user = userEvent.setup();
    const { props } = bar();
    for (const name of ['Текст', 'Черга', 'Звучання', 'Зараз грає', 'Зараз грає: Midnight Echo Ambient Session']) await user.click(button(name));
    expect(vi.mocked(props.onPanel).mock.calls.flat()).toEqual(['lyrics', 'queue', 'sound', 'now', 'now']);
  });

  it('with nothing to play the transport is off; without a next track — only "next"', () => {
    const { props, rerender } = bar();
    expect([button('Відтворити').disabled, button('Наступний трек').disabled]).toEqual([false, true]);
    rerender(<PlayerBar {...props} track={null} volume={0} />);
    expect(screen.getByText('Нічого не грає')).toBeTruthy();
    expect(['Відтворити', 'Попередній трек', 'Наступний трек'].map((name) => button(name).disabled)).toEqual([true, true, true]);
    expect(button('Увімкнути звук')).toBeTruthy();
  });

  it('the position: one seek per key press, by the given step; off when there is nothing to seek in', () => {
    const onSeek = vi.fn();
    const scrubber = { labels: playerLabels, progress: 50, positionLabel: '2:48', durationLabel: '6:21', step: 2 };
    const { rerender } = render(<PlayerScrubber {...scrubber} onSeek={onSeek} />);
    const slider = screen.getByRole('slider', { name: 'Позиція відтворення' });
    expect(slider.getAttribute('aria-valuetext')).toBe('2:48 з 6:21');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(onSeek.mock.calls).toEqual([[52]]);
    rerender(<PlayerScrubber {...scrubber} />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(onSeek).toHaveBeenCalledOnce();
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
    const progress = within(region).getByRole('progressbar', { name: 'Позиція відтворення' });
    expect((progress as HTMLProgressElement).value).toBe(44);
    expect(progress.getAttribute('aria-valuetext')).toBe('2:48 з 6:21');
    await user.click(within(region).getByRole('button', { name: 'Відтворити' }));
    expect(onPlayPause).toHaveBeenCalledOnce();
    await user.click(within(region).getByRole('button', { name: 'Відкрити музику' }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect(within(region).getAllByRole('button').map((control) => control.getAttribute('aria-label'))).toEqual(['Відкрити музику', 'Додати до улюблених', 'Відтворити']);
    expect(within(region).queryByRole('list')).toBeNull();
  });

  it('nothing playing: the hint, play disabled, no progress', () => {
    render(<NowPlaying labels={labels} track={null} onPlayPause={vi.fn()} />);
    expect(screen.getByText('Оберіть трек')).toBeTruthy();
    expect(button('Відтворити').disabled).toBe(true);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});

describe('every view of the player', () => {
  it('says why there is no sound', () => {
    const notice = 'Натисніть «Відтворити».';
    bar({ notice });
    render(<NowPlaying labels={labels} track={track} notice={notice} />);
    render(<MusicMiniPlayer label="Міні-плеєр" labels={labels} track={track} notice={notice} />);
    expect(screen.getAllByRole('alert').map((alert) => alert.textContent)).toEqual([notice, notice, notice]);
  });

  it('a cover that does not load leaves the drawn one', () => {
    const { container } = render(<NowPlaying labels={labels} track={{ ...track, coverUrl: '/broken.webp' }} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
  });
});
