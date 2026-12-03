import type { Meta, StoryObj } from '@storybook/react-vite';
import { Rift } from '@riftroom/ui';
import { expect, waitFor } from 'storybook/test';

/**
 * Visual experiment of PR C (kept for the record): the same deterministic torn sheets (Torn Reality)
 * rendered as A — 2.5D (SVG sheets in the 3D camera's frame units) and B — true 3D (Three.js / R3F).
 * B was chosen for the hero; A is the WebGL / context-loss fallback and the compact variant.
 */
const meta = {
  title: 'Rift/Visual experiments',
  // Real WebGL: runs in the `--mode webgl` pass (vitest.config.ts), one file at a time.
  tags: ['webgl'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const Panel = ({ label, renderer }: { label: string; renderer: 'auto' | 'svg' }) => (
  <figure className="relative m-0 h-full min-w-0 flex-1 overflow-hidden bg-stage">
    {/* Explicit quality: the 3D scene even on software WebGL (CI), see Rift/Rift. */}
    <Rift variant="hero" renderer={renderer} quality="balanced" />
    <figcaption className="absolute top-4 left-4 rounded-md bg-background/70 px-2 py-1 text-caption text-muted-foreground">{label}</figcaption>
  </figure>
);

export const Rift25D: Story = {
  name: 'A · 2.5D (SVG layers)',
  render: () => (
    <div className="flex h-dvh">
      <Panel label="A · 2.5D" renderer="svg" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('canvas')).toBeNull();
  },
};

export const Rift3D: Story = {
  name: 'B · 3D (WebGL)',
  render: () => (
    <div className="flex h-dvh">
      <Panel label="B · 3D" renderer="auto" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-rift-status="ready"]')).not.toBeNull(), { timeout: 20_000 });
  },
};

export const SideBySide: Story = {
  name: 'A vs B · side by side',
  render: () => (
    <div className="flex h-dvh gap-px bg-border">
      <Panel label="A · 2.5D" renderer="svg" />
      <Panel label="B · 3D" renderer="auto" />
    </div>
  ),
};
