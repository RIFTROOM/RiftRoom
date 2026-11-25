import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { WorkspaceDemo } from '../../mocks/workspace';

/**
 * Workspace compositions on the real components with the approved global header (D-7 = A,
 * 2026-11-25); the A/B comparison stays in Workspace/Header (D-7). Fixed-size stories exercise the container
 * queries of WorkspaceFrame, so tablet and mobile can be reviewed inside Storybook.
 */
const meta = {
  title: 'Workspace/Workspace',
  component: WorkspaceDemo,
  parameters: { layout: 'fullscreen' },
  args: { surface: 'empty', header: 'A' },
} satisfies Meta<typeof WorkspaceDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const noHorizontalOverflow = async (root: HTMLElement) => {
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth + 1);
};

export const EmptyStage: Story = {
  name: 'Empty Stage',
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('main', { name: 'Головна область' })).toHaveAttribute('data-mode', 'empty');
  },
};

export const ChatExpanded: Story = {
  name: 'Chat expanded',
  args: { surface: 'chat' },
};

export const MusicExpanded: Story = {
  name: 'Music expanded',
  args: { surface: 'music' },
};

/** Story-local state only: try expand / collapse. Real moves with preserved state are Stage 4. */
export const Interactive: Story = {
  args: { interactive: true },
  play: async ({ canvas, canvasElement }) => {
    const frame = within(canvasElement);
    await userEvent.click(canvas.getAllByRole('button', { name: 'Відкрити чат у головній області' })[0] as HTMLElement);
    await waitFor(() => expect(frame.getByRole('main')).toHaveAttribute('data-mode', 'content'));
    // Chat is not duplicated: it left the Dock, Music fills it.
    await waitFor(() => expect(frame.getByRole('complementary', { name: 'Віджети' })).toHaveAttribute('data-layout', 'full'));
    await userEvent.click(canvas.getByRole('button', { name: 'Повернути чат на бічну панель' }));
    await waitFor(() => expect(frame.getByRole('main')).toHaveAttribute('data-mode', 'empty'));
  },
};

export const Desktop: Story = {
  name: 'Desktop · 1440×900',
  args: { size: { width: 1440, height: 900 } },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    const dock = canvas.getByRole('complementary', { name: 'Віджети' });
    const width = dock.getBoundingClientRect().width;
    await expect(width).toBeGreaterThanOrEqual(340);
    await expect(width).toBeLessThanOrEqual(400);
    await expect(getComputedStyle(canvas.getByRole('navigation')).flexDirection).toBe('column');
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};

export const Tablet: Story = {
  name: 'Tablet · 768×1024',
  args: { size: { width: 768, height: 1024 } },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('complementary', { name: 'Віджети' }).getBoundingClientRect().width).toBe(300);
    await expect(getComputedStyle(canvas.getByRole('navigation')).flexDirection).toBe('column');
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};

/** Proposal (DESIGN D-9 open): one surface, mini player, bottom navigation — no Dock. */
export const Mobile: Story = {
  name: 'Mobile · 390×844',
  args: { size: { width: 390, height: 844 }, header: 'A' },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole('complementary', { name: 'Віджети' })).toBeNull();
    await expect(getComputedStyle(canvas.getByRole('navigation')).flexDirection).toBe('row');
    await expect(canvas.getByRole('region', { name: 'Міні-плеєр' })).toBeVisible();
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};

export const MobileSmall: Story = {
  name: 'Mobile · 320×640',
  args: { size: { width: 320, height: 640 }, header: 'A', surface: 'chat' },
  parameters: { layout: 'centered' },
  play: async ({ canvasElement }) => {
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};
