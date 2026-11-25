import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { ChatWidget, MusicWidget } from '@riftroom/ui';
import { expect, fn, userEvent, waitFor } from 'storybook/test';
import { chatLabels, conversations, messages, musicLabels, tracks } from '../../mocks/workspace';

const meta = {
  title: 'Workspace/Widgets',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const dockBox =
  (height: number): Decorator =>
  (Story) => (
  <div className="flex w-[380px] flex-col" style={{ height }}>
    <Story />
  </div>
);
const stageBox: Decorator = (Story) => (
  <div className="flex h-[760px] w-[1040px] max-w-full flex-col">
    <Story />
  </div>
);

const longConversation = {
  id: 'long',
  title: 'Олександра-Вікторія Ковальчук-Грушевська та друзі з кімнати «Нічні сесії»',
  initials: 'ОК',
  preview:
    'Дуже довге повідомлення без пробілів-перенесень: Ґрунтовнийембієнтнийремікснатрилогіюїжачків і ще кілька слів, щоб перевірити обрізання',
  timeLabel: 'Вчора',
  unreadCount: 128,
};

const music = {
  labels: musicLabels,
  track: tracks[0] ?? null,
  isPlaying: true,
  progress: 44,
  positionLabel: '2:48',
  durationLabel: '6:21',
  queue: tracks.slice(1),
  onPlayPause: fn(),
  onNext: fn(),
  onPrevious: fn(),
  onSeek: fn(),
  onToggleLike: fn(),
  onExpand: fn(),
  onCollapse: fn(),
};

export const ChatDockShared: Story = {
  name: 'Chat · Dock shared',
  decorators: [dockBox(420)],
  render: () => <ChatWidget placement="dock-shared" labels={chatLabels} conversations={conversations} onExpand={fn()} onSelectConversation={fn()} />,
};

export const ChatDockFull: Story = {
  name: 'Chat · Dock full',
  decorators: [dockBox(820)],
  render: () => (
    <ChatWidget placement="dock-full" labels={chatLabels} conversations={conversations} activeConversationId="c2" onExpand={fn()} onSelectConversation={fn()} />
  ),
};

export const ChatStage: Story = {
  name: 'Chat · Stage',
  decorators: [stageBox],
  render: () => (
    <ChatWidget
      placement="stage"
      labels={chatLabels}
      conversations={conversations}
      activeConversationId="c1"
      messages={messages}
      activeConversationSubtitle="Слухає Midnight Echo"
      onCollapse={fn()}
      onSelectConversation={fn()}
      onSend={fn()}
    />
  ),
  play: async ({ canvas }) => {
    const composer = canvas.getByRole('textbox', { name: 'Повідомлення' });
    const send = canvas.getByRole('button', { name: 'Надіслати' });
    await expect(send).toBeDisabled();
    await userEvent.type(composer, 'До зустрічі о 21:00 — ґ є і ї{Enter}');
    await waitFor(() => expect(composer).toHaveValue(''));
  },
};

export const ChatEmptyState: Story = {
  name: 'Chat · Empty state',
  decorators: [dockBox(420)],
  render: () => <ChatWidget placement="dock-shared" labels={chatLabels} conversations={[]} onExpand={fn()} />,
};

export const ChatLongText: Story = {
  name: 'Chat · Long text',
  decorators: [dockBox(420)],
  render: () => <ChatWidget placement="dock-shared" labels={chatLabels} conversations={[longConversation, ...conversations]} onSelectConversation={fn()} />,
  play: async ({ canvasElement }) => {
    // Long names and messages are truncated inside the widget, never widening it.
    const widget = canvasElement.querySelector<HTMLElement>('[data-slot="widget"]') as HTMLElement;
    await expect(widget.scrollWidth).toBeLessThanOrEqual(widget.clientWidth + 1);
  },
};

export const ChatUnread: Story = {
  name: 'Chat · Unread messages',
  decorators: [dockBox(420)],
  render: () => <ChatWidget placement="dock-shared" labels={chatLabels} conversations={conversations} onSelectConversation={fn()} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText('2 непрочитаних')).toBeInTheDocument();
    await expect(canvas.getByText('5 непрочитаних')).toBeInTheDocument();
  },
};

export const MusicDockShared: Story = {
  name: 'Music · Dock shared',
  decorators: [dockBox(400)],
  render: () => <MusicWidget placement="dock-shared" {...music} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Пауза' }));
    await expect(music.onPlayPause).toHaveBeenCalled();
    await expect(canvas.getByRole('slider', { name: 'Позиція відтворення' })).toHaveAttribute('aria-valuetext', '2:48 з 6:21');
  },
};

export const MusicDockFull: Story = {
  name: 'Music · Dock full',
  decorators: [dockBox(820)],
  render: () => <MusicWidget placement="dock-full" {...music} />,
};

export const MusicStage: Story = {
  name: 'Music · Stage',
  decorators: [stageBox],
  render: () => <MusicWidget placement="stage" {...music} shuffle onToggleShuffle={fn()} onToggleRepeat={fn()} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Перемішати' })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('list', { name: 'Далі в черзі' })).toBeInTheDocument();
  },
};

/** Narrow Stage (e.g. 1024px window): two columns, nothing clipped — controls stay inside the widget. */
export const MusicStageNarrow: Story = {
  name: 'Music · Stage narrow',
  decorators: [
    (Story) => (
      <div className="flex h-[680px] w-[552px] flex-col">
        <Story />
      </div>
    ),
  ],
  render: () => <MusicWidget placement="stage" {...music} />,
  play: async ({ canvas, canvasElement }) => {
    const widget = (canvasElement.querySelector('[data-slot="widget"]') as HTMLElement).getBoundingClientRect();
    const play = canvas.getByRole('button', { name: 'Пауза' }).getBoundingClientRect();
    await expect(play.bottom).toBeLessThanOrEqual(widget.bottom);
    await expect(canvas.getByRole('slider', { name: 'Позиція відтворення' })).toBeVisible();
  },
};

export const MusicEmptyTrack: Story = {
  name: 'Music · Empty track',
  decorators: [dockBox(400)],
  render: () => <MusicWidget placement="dock-shared" {...music} track={null} isPlaying={false} queue={[]} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Нічого не грає')).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: 'Відтворити' })).toBeDisabled();
    await expect(canvas.getByRole('button', { name: 'Наступний трек' })).toBeDisabled();
  },
};

export const MusicLongTitle: Story = {
  name: 'Music · Long track title',
  decorators: [dockBox(400)],
  render: () => (
    <MusicWidget
      placement="dock-shared"
      {...music}
      track={{
        id: 'long',
        title: 'Ґрафітові хмари над нічним Дніпром (Extended Ambient Version, Live at Kyiv Planetarium)',
        artist: 'Kyiv Nocturne Orchestra & Півн. Вітер feat. Олександра-Вікторія',
        durationLabel: '12:47',
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const widget = canvasElement.querySelector<HTMLElement>('[data-slot="widget"]') as HTMLElement;
    await expect(widget.scrollWidth).toBeLessThanOrEqual(widget.clientWidth + 1);
  },
};
