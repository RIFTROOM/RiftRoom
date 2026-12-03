import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { Rift } from '@riftroom/ui';
import { expect, waitFor } from 'storybook/test';

const box =
  (width: number | string, height: number | string): Decorator =>
  (Story) => (
    <div className="overflow-hidden bg-stage" style={{ width, height }}>
      <Story />
    </div>
  );

const rift = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-slot="rift"]') as HTMLElement;

/** Waits until the hero is final: WebGL frames rendered, or the 2.5D fallback in place. */
const settled = (root: HTMLElement) =>
  waitFor(
    () => {
      const status = rift(root).dataset.riftStatus;
      if (status === 'loading' || status === 'probing') throw new Error('Rift still loading');
      return status;
    },
    { timeout: 20_000 },
  );

const meta = {
  title: 'Rift/Rift',
  // Real WebGL: runs in the `--mode webgl` pass (vitest.config.ts), one file at a time.
  tags: ['webgl'],
  component: Rift,
  parameters: { layout: 'fullscreen' },
  // An explicit quality requests the 3D scene even on software WebGL (CI has no GPU), so these stories
  // keep testing the WebGL path; `quality="auto"` on a software renderer shows the 2.5D Rift instead.
  args: { variant: 'hero', quality: 'balanced' },
} satisfies Meta<typeof Rift>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HeroDefault: Story = {
  name: 'Hero · Default',
  decorators: [box('100%', '100dvh')],
  play: async ({ canvasElement }) => {
    await expect(await settled(canvasElement)).toBe('ready');
    await expect(rift(canvasElement)).toHaveAttribute('data-rift-renderer', 'webgl');
    // Decorative: hidden from assistive technology.
    await expect(rift(canvasElement).closest('[aria-hidden="true"]')).not.toBeNull();
  },
};

export const HeroLargeDesktop: Story = { name: 'Hero · Large desktop 1920×1080', decorators: [box(1920, 1080)] };
export const HeroUltraWide: Story = { name: 'Hero · Ultra wide 2560×1080', decorators: [box(2560, 1080)] };

export const Compact: Story = {
  name: 'Compact (Auth)',
  args: { variant: 'compact' },
  parameters: { layout: 'centered' },
  render: (args) => (
    <div className="flex flex-col items-center gap-6 bg-stage p-10">
      <Rift {...args} />
      <span className="text-body font-light tracking-wordmark">RIFTROOM</span>
    </div>
  ),
  play: async ({ canvasElement }) => {
    // Lightweight: SVG only, no canvas / WebGL context.
    await expect(canvasElement.querySelector('canvas')).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="rift-layered"]')).not.toBeNull();
  },
};

export const Mark: Story = {
  args: { variant: 'mark' },
  parameters: { layout: 'centered' },
  render: () => (
    <div className="flex items-end gap-8 bg-stage p-10">
      <Rift variant="mark" className="size-4" />
      <Rift variant="mark" className="size-6" />
      <Rift variant="mark" className="size-8" />
      <Rift variant="mark" className="size-16" decorative={false} label="RIFTROOM" />
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole('img', { name: 'RIFTROOM' })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="rift-mark"]')).toHaveLength(4);
    await expect(canvasElement.querySelector('canvas')).toBeNull();
  },
};

export const Static: Story = {
  args: { animated: false },
  decorators: [box(1440, 900)],
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    await expect(rift(canvasElement)).toHaveAttribute('data-rift-animated', 'false');
  },
};

/** Follows the OS setting: story tests run with prefers-reduced-motion: reduce, so the Rift must be static there. */
export const ReducedMotion: Story = {
  name: 'Reduced motion',
  decorators: [box(1440, 900)],
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    await expect(rift(canvasElement)).toHaveAttribute('data-rift-animated', reduced ? 'false' : 'true');
  },
};

/** Real detection path: WebGL contexts are unavailable for this story. */
export const NoWebGL: Story = {
  name: 'No WebGL → 2.5D fallback',
  decorators: [box(1440, 900)],
  beforeEach: () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      if (id === 'webgl' || id === 'webgl2' || id === 'experimental-webgl') return null;
      return (original as (...a: unknown[]) => unknown).call(this, id, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
    return () => {
      HTMLCanvasElement.prototype.getContext = original;
    };
  },
  play: async ({ canvasElement }) => {
    await expect(await settled(canvasElement)).toBe('fallback');
    await expect(rift(canvasElement)).toHaveAttribute('data-rift-renderer', 'svg');
    await expect(canvasElement.querySelector('canvas')).toBeNull();
    // Not a black rectangle: the layered abyss is drawn.
    await expect(canvasElement.querySelectorAll('[data-slot="rift-layered"] path').length).toBeGreaterThan(10);
  },
};

/** The GPU drops the context mid-session: the Rift switches to the 2.5D version, nothing else breaks. */
export const ContextLost: Story = {
  name: 'Context lost → fallback',
  decorators: [box(1440, 900)],
  play: async ({ canvasElement }) => {
    await expect(await settled(canvasElement)).toBe('ready');
    const canvas = canvasElement.querySelector('canvas') as HTMLCanvasElement;
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    await waitFor(() => expect(rift(canvasElement)).toHaveAttribute('data-rift-renderer', 'svg'));
    await expect(canvasElement.querySelector('[data-slot="rift-layered"]')).not.toBeNull();
  },
};

export const Responsive: Story = {
  name: 'Responsive · 390×844',
  decorators: [box(390, 844)],
  play: async ({ canvasElement }) => {
    await settled(canvasElement);
    const root = rift(canvasElement);
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth + 1);
  },
};
