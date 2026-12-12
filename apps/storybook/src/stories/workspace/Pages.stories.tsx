import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { MusicMiniPlayer, MusicPage, NowPlaying, type MusicPagePlayer } from '@riftroom/ui';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { ChatPageDemo, musicLabels, musicPageLabels, tracks, useMusicDemo } from '../../mocks/workspace';

/**
 * The Chat and Music sections and the compact player (D-15, redesign 3/3) on the real components,
 * with story-local state. Sizes exercise the pages' own container queries.
 */
const meta = {
  title: 'Workspace/Pages',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const box =
  (width: number, height: number): Decorator =>
  (Story) => (
    <div className="flex flex-col" style={{ width, height, maxWidth: '100%' }}>
      <Story />
    </div>
  );

const noOverflow = async (root: HTMLElement) => {
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth + 1);
};

/**
 * Short (Stage 4.7 reflow): a phone above its software keyboard, or 200% text. The messages keep a
 * usable height instead of being squeezed to 0px; the page scrolls to reach the composer.
 */
export const ChatShort: Story = {
  name: 'Chat · short (keyboard / 200% text)',
  decorators: [box(360, 300)],
  render: () => <ChatPageDemo />,
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole('region', { name: 'Чат' });
    const log = within(page).getByRole('log', { name: 'Повідомлення' });
    await expect(log.parentElement?.closest('[data-slot="scroll-area"]')?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(100);
    const composer = within(page).getByRole('textbox', { name: /^Повідомлення$/ });
    composer.scrollIntoView({ block: 'nearest' });
    const area = page.getBoundingClientRect();
    await waitFor(() => expect(composer.getBoundingClientRect().bottom).toBeLessThanOrEqual(area.bottom + 1));
    await noOverflow(canvasElement);
  },
};

/** Wide: conversations and the open conversation side by side, split by a hairline. */
export const ChatDesktop: Story = {
  name: 'Chat · desktop',
  decorators: [box(1040, 720)],
  render: () => <ChatPageDemo />,
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole('region', { name: 'Чат' });
    await expect(within(page).getByRole('region', { name: 'Розмови' })).toBeVisible();
    await expect(within(page).getByRole('log', { name: 'Повідомлення' })).toBeVisible();
    // "Back" exists only on a narrow page (display: none here, so not in the accessibility tree).
    await expect(within(page).queryByRole('button', { name: 'До розмов' })).toBeNull();
    await expect(within(page).getByRole('button', { name: 'Надіслати — незабаром' })).toBeDisabled();
    await noOverflow(canvasElement);
  },
};

/** Narrow: one at a time — the conversation with "back", then the list; focus follows. */
export const ChatNarrow: Story = {
  name: 'Chat · narrow',
  decorators: [box(360, 700)],
  render: () => <ChatPageDemo />,
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole('region', { name: 'Чат' });
    await expect(within(page).queryByRole('region', { name: 'Розмови' })).toBeNull();
    await userEvent.click(within(page).getByRole('button', { name: 'До розмов' }));
    await waitFor(() => expect(within(page).getByRole('region', { name: 'Розмови' })).toBeVisible());
    await expect(within(page).getByRole('button', { name: /Олексій Коваль/ })).toHaveFocus();
    await userEvent.click(within(page).getByRole('button', { name: /Марія Шевчук/ }));
    await waitFor(() => expect(within(page).getByRole('heading', { level: 3, name: 'Марія Шевчук' })).toHaveFocus());
    await noOverflow(canvasElement);
  },
};

function MusicPageStory() {
  const music = useMusicDemo();
  return <MusicPage {...music} queue={tracks.slice(1)} likedTracks={music.liked && music.track ? [music.track] : []} onCollapse={() => {}} />;
}

export const MusicDesktop: Story = {
  name: 'Music · desktop',
  decorators: [box(1040, 760)],
  render: () => <MusicPageStory />,
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole('region', { name: 'Музика' });
    await userEvent.click(within(page).getByRole('button', { name: 'Додати до вподобаного' }));
    await expect(within(page).getByRole('list', { name: 'Вподобане' })).toHaveTextContent('Midnight Echo');
    await expect(within(page).getByRole('button', { name: 'Наступний трек — незабаром' })).toBeDisabled();
    await noOverflow(canvasElement);
  },
};

export const MusicNarrow: Story = {
  name: 'Music · narrow',
  decorators: [box(360, 760)],
  render: () => <MusicPageStory />,
  play: async ({ canvasElement }) => {
    await noOverflow(canvasElement);
  },
};

const nothing = () => {};

/** The real player's sections (Stage 8) with story-local state: no sound, no requests. */
function MusicPlayerStory({ notice }: { notice?: string }) {
  const music = useMusicDemo();
  const [queue, setQueue] = useState(tracks.slice(1, 4));
  const [query, setQuery] = useState('');
  const [volume, setVolume] = useState(70);
  const list = { busy: false, hasMore: false, empty: 'Нічого не знайдено.', onMore: nothing, onRetry: nothing };
  const found = tracks.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase()));
  const player: MusicPagePlayer = {
    labels: {
      volume: 'Гучність',
      mute: 'Вимкнути звук',
      unmute: 'Увімкнути звук',
      search: 'Пошук треків',
      catalogue: 'Треки',
      loading: 'Завантаження…',
      more: 'Показати ще',
      retry: 'Спробувати ще раз',
      clearQueue: 'Очистити чергу',
      likeTrack: (title) => `Додати до вподобаного: ${title}`,
      queueTrack: (title) => `Додати в чергу: ${title}`,
      moveUp: (title) => `Вище в черзі: ${title}`,
      moveDown: (title) => `Нижче в черзі: ${title}`,
      removeFromQueue: (title) => `Прибрати з черги: ${title}`,
    },
    volume,
    onVolume: setVolume,
    seekStep: 1,
    onPlayEntry: nothing,
    onRemoveEntry: (id) => setQueue((all) => all.filter((item) => item.id !== id)),
    onMoveEntry: nothing,
    onClearQueue: () => setQueue([]),
    query,
    onQuery: setQuery,
    resultsSummary: query === '' ? '' : `Знайдено треків: ${found.length}`,
    results: { ...list, tracks: found.map((track) => ({ ...track, liked: track.id === 't2' })) },
    liked: { ...list, tracks: tracks.slice(1, 2).map((track) => ({ ...track, liked: true })) },
    onPlayTrack: nothing,
    onQueueTrack: nothing,
    onLikeTrack: nothing,
  };
  return <MusicPage {...music} isPlaying={music.isPlaying && notice === undefined} queue={queue} onPrevious={nothing} onNext={nothing} onSeek={nothing} onCollapse={nothing} notice={notice} player={player} />;
}

export const MusicPlayerDesktop: Story = {
  name: 'Music · real player, desktop',
  decorators: [box(1040, 760)],
  render: () => <MusicPlayerStory />,
  play: async ({ canvas, canvasElement }) => {
    const page = canvas.getByRole('region', { name: 'Музика' });
    await userEvent.type(within(page).getByRole('searchbox', { name: 'Пошук треків' }), 'low');
    await expect(within(within(page).getByRole('list', { name: 'Треки' })).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(within(page).getByRole('button', { name: 'Очистити чергу' }));
    await expect(within(page).getByText('Черга порожня.')).toBeVisible();
    await userEvent.clear(within(page).getByRole('searchbox', { name: 'Пошук треків' }));
    await noOverflow(canvasElement);
  },
};

/** The browser waits for a press (autoplay), on a phone. */
export const MusicPlayerNarrow: Story = {
  name: 'Music · real player, narrow, blocked',
  decorators: [box(360, 760)],
  render: () => <MusicPlayerStory notice="Браузер не дозволив почати звук. Натисніть «Відтворити»." />,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('alert')).toBeVisible();
    await noOverflow(canvasElement);
  },
};

function NowPlayingStory() {
  const music = useMusicDemo();
  return <NowPlaying {...music} onOpen={() => {}} />;
}

/** Compact Now Playing as in the context panel. */
export const CompactNowPlaying: Story = {
  name: 'Now Playing · compact',
  decorators: [box(340, 260)],
  render: () => <NowPlayingStory />,
  play: async ({ canvas }) => {
    const region = canvas.getByRole('region', { name: 'Зараз грає' });
    await userEvent.click(within(region).getByRole('button', { name: 'Пауза' }));
    await expect(within(region).getByRole('button', { name: 'Відтворити' })).toBeInTheDocument();
    await expect(within(region).getByRole('progressbar', { name: 'Позиція відтворення' })).toHaveProperty('value', 44);
  },
};

export const CompactNowPlayingEmpty: Story = {
  name: 'Now Playing · nothing playing',
  decorators: [box(340, 200)],
  render: () => <NowPlaying labels={musicPageLabels} track={null} onPlayPause={() => {}} onOpen={() => {}} />,
};

/** Mobile mini player: track (opens Music) and play / pause on 44 px targets. */
export const MiniPlayer: Story = {
  name: 'Mini player · mobile',
  decorators: [box(375, 80)],
  render: () => <MusicMiniPlayer label="Міні-плеєр" labels={musicLabels} track={tracks[0] ?? null} isPlaying progress={44} onPlayPause={() => {}} onOpen={() => {}} />,
  play: async ({ canvas }) => {
    const region = canvas.getByRole('region', { name: 'Міні-плеєр' });
    for (const button of within(region).getAllByRole('button')) await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};
