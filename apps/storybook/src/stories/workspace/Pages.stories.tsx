import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { MusicMiniPlayer, NowPlaying } from '@riftroom/ui';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { MusicPageDemo } from '../../mocks/music';
import { ChatPageDemo, musicLabels, tracks, useMusicDemo } from '../../mocks/workspace';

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

/** The Music page is as high as the window: only its width is set here. */
const phone: Decorator = (Story) => (
  <div style={{ width: 390, maxWidth: '100%' }}>
    <Story />
  </div>
);
const full = { layout: 'fullscreen' } as const;

/** Floating sidebar and player over the blurred cover (D-17). */
export const MusicHome: Story = {
  name: 'Music · home',
  parameters: full,
  render: () => <MusicPageDemo onCollapse={() => {}} />,
  play: async ({ canvas, canvasElement }) => {
    const player = within(canvas.getByRole('region', { name: 'Плеєр' }));
    await userEvent.click(player.getByRole('button', { name: 'Додати до улюблених' }));
    await userEvent.click(canvas.getByRole('link', { name: 'Улюблені' }));
    await expect(canvas.getByRole('list', { name: 'Треки' })).toHaveTextContent('Midnight Echo');
    await userEvent.click(player.getByRole('button', { name: 'Наступний трек' }));
    await expect(player.getByText('Northern Lights')).toBeVisible();
    await userEvent.type(canvas.getByRole('searchbox', { name: 'Пошук треків' }), 'low');
    await expect(within(canvas.getByRole('list', { name: 'Треки' })).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.clear(canvas.getByRole('searchbox', { name: 'Пошук треків' }));
    await noOverflow(canvasElement);
  },
};

export const MusicQueue: Story = {
  name: 'Music · queue',
  parameters: full,
  render: () => <MusicPageDemo view="queue" />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Нижче в черзі: Northern Lights' }));
    await expect(within(canvas.getByRole('list', { name: 'Черга' })).getAllByRole('listitem')[2]).toHaveTextContent('Northern Lights');
  },
};

/** Six bands over the spectrum, and one effect at a time. */
export const MusicSound: Story = {
  name: 'Music · sound',
  parameters: full,
  render: () => <MusicPageDemo view="sound" />,
  play: async ({ canvas }) => {
    const band = canvas.getByRole('slider', { name: '60 Гц' });
    band.focus();
    await userEvent.keyboard('{ArrowUp}');
    await expect(band).toHaveAttribute('aria-valuenow', '4.5');
    await userEvent.click(canvas.getByRole('button', { name: 'Телефон' }));
    await expect(canvas.getByRole('button', { name: 'Телефон' })).toHaveAttribute('aria-pressed', 'true');
  },
};

export const MusicLyrics: Story = {
  name: 'Music · synced text',
  parameters: full,
  render: () => <MusicPageDemo view="lyrics" />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Опівночі все звучить повільніше' }));
    await expect(canvas.getByRole('button', { name: 'Опівночі все звучить повільніше' })).toHaveAttribute('aria-current', 'true');
  },
};

/** A phone: the sections are tabs under the player; the browser waits for a press (autoplay). */
export const MusicPhone: Story = {
  name: 'Music · phone, blocked',
  parameters: full,
  decorators: [phone],
  render: () => <MusicPageDemo view="library" notice="Браузер не дозволив почати звук. Натисніть «Відтворити»." />,
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('alert')).toBeVisible();
    await expect(within(canvas.getByRole('navigation', { name: 'Розділи музики' })).getByRole('button', { name: 'Ще' })).toBeVisible();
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
  render: () => <NowPlaying labels={musicLabels} track={null} onPlayPause={() => {}} onOpen={() => {}} />,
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
