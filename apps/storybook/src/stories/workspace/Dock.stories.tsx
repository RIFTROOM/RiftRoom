import type { Meta, StoryObj } from '@storybook/react-vite';
import { ChatWidget, MusicWidget, WorkspaceDock, WorkspaceDockItem } from '@riftroom/ui';
import { expect, fn } from 'storybook/test';
import { chatLabels, conversations, musicLabels, tracks } from '../../mocks/workspace';

const meta = {
  title: 'Workspace/Dock',
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="flex h-[860px] w-[380px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const musicProps = {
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
  onExpand: fn(),
};

export const Shared: Story = {
  render: () => (
    <WorkspaceDock label="Віджети">
      <WorkspaceDockItem>
        <ChatWidget placement="dock-shared" labels={chatLabels} conversations={conversations} onExpand={fn()} />
      </WorkspaceDockItem>
      <WorkspaceDockItem size="natural">
        <MusicWidget placement="dock-shared" {...musicProps} />
      </WorkspaceDockItem>
    </WorkspaceDock>
  ),
};

export const ChatFull: Story = {
  name: 'Chat full',
  render: () => (
    <WorkspaceDock label="Віджети">
      <WorkspaceDockItem>
        <ChatWidget placement="dock-full" labels={chatLabels} conversations={conversations} onExpand={fn()} />
      </WorkspaceDockItem>
    </WorkspaceDock>
  ),
};

export const MusicFull: Story = {
  name: 'Music full',
  render: () => (
    <WorkspaceDock label="Віджети">
      <WorkspaceDockItem size="natural">
        <MusicWidget placement="dock-full" {...musicProps} />
      </WorkspaceDockItem>
    </WorkspaceDock>
  ),
};

/** Many conversations in a short Dock: the list scrolls inside the widget, the Dock does not grow. */
export const Overflow: Story = {
  decorators: [
    (Story) => (
      <div className="flex h-[640px] w-[340px]">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <WorkspaceDock label="Віджети">
      <WorkspaceDockItem>
        <ChatWidget
          placement="dock-shared"
          labels={chatLabels}
          conversations={[...conversations, ...conversations.map((c) => ({ ...c, id: `${c.id}-2` }))]}
          onExpand={fn()}
        />
      </WorkspaceDockItem>
      <WorkspaceDockItem size="natural">
        <MusicWidget placement="dock-shared" {...musicProps} />
      </WorkspaceDockItem>
    </WorkspaceDock>
  ),
  play: async ({ canvas, canvasElement }) => {
    const dock = canvas.getByRole('complementary', { name: 'Віджети' });
    await expect(dock.getBoundingClientRect().height).toBeLessThanOrEqual(641);
    const viewport = canvasElement.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') as HTMLElement;
    await expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
  },
};
