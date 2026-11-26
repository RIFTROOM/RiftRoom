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

const riftSettled = (root: HTMLElement) =>
  waitFor(
    () => {
      const status = root.querySelector<HTMLElement>('[data-slot="rift"]')?.dataset.riftStatus;
      if (!status || status === 'loading' || status === 'probing') throw new Error('Rift not ready');
      return status;
    },
    { timeout: 20_000 },
  );

/** Empty Workspace: Header A, Sidebar, Dock over the full-screen Infinite Rift background. */
export const EmptyStage: Story = {
  name: 'Empty Stage over the Rift',
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('main', { name: 'Головна область' })).toHaveAttribute('data-mode', 'empty');
    // quality="auto" (as in the app): the 3D scene on a GPU, the static 2.5D Rift on software WebGL (CI).
    const status = await riftSettled(canvasElement);
    const hero = canvasElement.querySelector<HTMLElement>('[data-slot="rift"]') as HTMLElement;
    await expect(status).toBe(hero.dataset.riftRenderer === 'webgl' ? 'ready' : 'fallback');
    // The Rift is behind the UI: header, navigation and Dock stay on top and clickable.
    const layer = canvasElement.querySelector('[data-slot="workspace-background"]') as HTMLElement;
    await expect(getComputedStyle(layer).pointerEvents).toBe('none');
    await expect(layer).toHaveAttribute('aria-hidden', 'true');
    // Soft focus on the background alone; the Dock widgets are not filtered.
    await expect(getComputedStyle(layer.querySelector('[data-slot="workspace-background-focus"]') as HTMLElement).filter).toMatch(/^blur\(/);
    await expect(getComputedStyle(canvas.getByRole('complementary', { name: 'Віджети' })).filter).toBe('none');
  },
};

export const Desktop2560: Story = { name: 'Desktop · 2560×1440', args: { size: { width: 2560, height: 1440 } }, parameters: { layout: 'centered' } };
export const Desktop1920: Story = { name: 'Desktop · 1920×1080', args: { size: { width: 1920, height: 1080 } }, parameters: { layout: 'centered' } };
export const Laptop1280: Story = { name: 'Laptop · 1280×800', args: { size: { width: 1280, height: 800 } }, parameters: { layout: 'centered' } };

/** A module in the Stage sits on dark glass; the Rift stays behind the whole Workspace (one instance). */
export const ChatExpanded: Story = {
  name: 'Chat expanded over the Rift',
  args: { surface: 'chat' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="rift"]')).toHaveLength(1);
    await expect(canvasElement.querySelectorAll('canvas').length).toBeLessThanOrEqual(1);
    await expect(canvasElement.querySelector('main [data-slot="widget"]')?.className).toContain('glass-surface');
  },
};

export const MusicExpanded: Story = {
  name: 'Music expanded over the Rift',
  args: { surface: 'music' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-slot="rift"]')).toHaveLength(1);
    await expect(canvasElement.querySelectorAll('canvas').length).toBeLessThanOrEqual(1);
  },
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
