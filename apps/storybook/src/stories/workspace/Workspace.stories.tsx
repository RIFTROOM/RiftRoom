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

/** Home (D-15 app shell): sidebar, top bar, the Feed in the main area, Now Playing in the context panel. */
export const EmptyStage: Story = {
  name: 'Home',
  play: async ({ canvas, canvasElement }) => {
    const stage = canvas.getByRole('main', { name: 'Головна область' });
    await expect(stage).toHaveAttribute('data-mode', 'home');
    await expect(within(stage).getByRole('heading', { level: 2, name: 'Головна' })).toBeInTheDocument();
    const panel = canvas.getByRole('complementary', { name: 'Віджети' });
    await expect(within(panel).getByRole('heading', { name: 'Зараз грає' })).toBeInTheDocument();
    await expect(within(panel).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeInTheDocument();
    await expect(within(stage).getByRole('region', { name: 'Нова публікація' })).toBeInTheDocument();
    // No Rift, no WebGL, no decorative background layer in the app shell.
    await expect(canvasElement.querySelector('[data-slot="rift"]')).toBeNull();
    await expect(canvasElement.querySelector('canvas')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="workspace-background"]')).toBeNull();
  },
};

export const Desktop2560: Story = { name: 'Desktop · 2560×1440', args: { size: { width: 2560, height: 1440 } }, parameters: { layout: 'centered' } };
export const Desktop1920: Story = { name: 'Desktop · 1920×1080', args: { size: { width: 1920, height: 1080 } }, parameters: { layout: 'centered' } };
export const Laptop1280: Story = { name: 'Laptop · 1280×800', args: { size: { width: 1280, height: 800 } }, parameters: { layout: 'centered' } };

/** The Chat as the open page; Now Playing (with the queue) in the context panel. */
export const ChatExpanded: Story = {
  name: 'Chat page',
  args: { surface: 'chat' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvasElement.querySelector('[data-slot="feed"]')).toBeNull();
    await expect(canvas.getByRole('complementary', { name: 'Віджети' })).toBeInTheDocument();
    await expect(canvasElement.querySelector('canvas')).toBeNull();
  },
};

/** Music as the open page: the context panel keeps only Friends Activity. */
export const MusicExpanded: Story = {
  name: 'Music page',
  args: { surface: 'music' },
  play: async ({ canvas }) => {
    const panel = canvas.getByRole('complementary', { name: 'Віджети' });
    await expect(within(panel).queryByRole('heading', { name: 'Музика' })).toBeNull();
    await expect(within(panel).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeInTheDocument();
  },
};

/** Story-local state only: try expand / collapse. Real moves with preserved state are Stage 4. */
export const Interactive: Story = {
  args: { interactive: true },
  play: async ({ canvas, canvasElement }) => {
    const frame = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Відкрити музику в головній області' }));
    await waitFor(() => expect(frame.getByRole('main')).toHaveAttribute('data-mode', 'content'));
    await waitFor(() => expect(within(frame.getByRole('complementary', { name: 'Віджети' })).queryByRole('heading', { name: 'Музика' })).toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: 'Повернути музику на бічну панель' }));
    await waitFor(() => expect(frame.getByRole('main')).toHaveAttribute('data-mode', 'home'));
  },
};

export const Desktop: Story = {
  name: 'Desktop · 1440×900',
  args: { size: { width: 1440, height: 900 } },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    // Sidebar with labels (248 px) · main · context panel (320–360 px).
    const dock = canvas.getByRole('complementary', { name: 'Віджети' });
    const width = dock.getBoundingClientRect().width;
    // (the panel's 1px left hairline belongs to the grid cell)
    await expect(width).toBeGreaterThanOrEqual(319);
    await expect(width).toBeLessThanOrEqual(360);
    const nav = canvas.getByRole('navigation');
    await expect(nav.getBoundingClientRect().width).toBe(248);
    await expect(getComputedStyle(nav).flexDirection).toBe('column');
    // Friends Activity is in the panel; its strip copy above the feed is hidden at this width.
    await expect(within(dock).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeVisible();
    await expect(canvas.queryByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeNull();
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};

export const Tablet: Story = {
  name: 'Tablet · 768×1024',
  args: { size: { width: 768, height: 1024 } },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    // Icon rail, the main area, no context panel (Now Playing moves to the mini player, Friends
    // Activity to a strip above the feed).
    await expect(canvas.queryByRole('complementary', { name: 'Віджети' })).toBeNull();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeVisible();
    await expect(canvas.getByRole('navigation').getBoundingClientRect().width).toBe(72);
    await expect(canvas.getByRole('region', { name: 'Міні-плеєр' })).toBeVisible();
    await noHorizontalOverflow(canvasElement.querySelector('[data-slot="workspace-frame"]') as HTMLElement);
  },
};

/** Mobile: one column, mini player, bottom navigation — no context panel. */
export const Mobile: Story = {
  name: 'Mobile · 390×844',
  args: { size: { width: 390, height: 844 }, header: 'A' },
  parameters: { layout: 'centered' },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.queryByRole('complementary', { name: 'Віджети' })).toBeNull();
    await expect(canvas.getByRole('heading', { level: 3, name: 'Друзі зараз' })).toBeVisible();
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
