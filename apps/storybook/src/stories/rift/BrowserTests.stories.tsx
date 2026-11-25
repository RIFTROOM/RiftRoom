import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button, Rift } from '@riftroom/ui';
import { RiftHeroScene, type RiftFrameSample } from '@riftroom/ui/rift-3d';
import { expect, userEvent, waitFor } from 'storybook/test';

/**
 * Browser checks of the WebGL hero that unit tests cannot make. Not visual design stories.
 * (The original single-pixel WebGL smoke test stays in Rift/WebGL smoke test.)
 */
const meta = {
  title: 'Rift/Browser tests',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

interface DepthProfile {
  peak: number;
  leftRim: number;
  rightRim: number;
  nearWall: number;
  midWall: number;
  centre: number;
  widthUpper: number;
  widthLower: number;
}

const lum = (px: Uint8Array, i: number) => (0.2126 * (px[i] ?? 0) + 0.7152 * (px[i + 1] ?? 0) + 0.0722 * (px[i + 2] ?? 0)) / 255;

function row(frame: RiftFrameSample, fraction: number) {
  // readPixels rows are bottom-up.
  const y = Math.round(frame.height * (1 - fraction));
  return Array.from({ length: frame.width }, (_, x) => lum(frame.pixels, (y * frame.width + x) * 4));
}

/** Bright columns of a row: the lit edges of the opening. */
function rims(values: number[], threshold: number) {
  const bright = values.flatMap((v, x) => (v >= threshold ? [x] : []));
  return { left: bright[0] ?? -1, right: bright[bright.length - 1] ?? -1 };
}

function analyse(frame: RiftFrameSample): DepthProfile {
  const middle = row(frame, 0.5);
  const peak = Math.max(...middle);
  const { left, right } = rims(middle, peak * 0.5);
  const at = (f: number) => middle[Math.round(left + (right - left) * f)] ?? 0;
  const width = (fraction: number) => {
    const values = row(frame, fraction);
    const r = rims(values, Math.max(...values) * 0.5);
    return r.right - r.left;
  };
  return {
    peak,
    leftRim: left,
    rightRim: right,
    nearWall: Math.max(at(0.04), at(0.06), at(0.08)),
    midWall: at(0.25),
    centre: at(0.5),
    widthUpper: width(0.32),
    widthLower: width(0.7),
  };
}

function DepthHarness() {
  const [profile, setProfile] = useState<DepthProfile | null>(null);
  return (
    <div className="relative h-[800px] w-[1200px] bg-stage">
      <RiftHeroScene quality="balanced" animated={false} active onSample={(frame) => setProfile(analyse(frame))} />
      {profile && (
        <output data-testid="depth-profile" className="absolute top-3 left-3 text-caption text-muted-foreground">
          {JSON.stringify(profile)}
        </output>
      )}
    </div>
  );
}

/**
 * Spatial depth, measured on the rendered frame: both edges are lit, light decays from the edge
 * into the abyss, the centre is near-black, and the opening has a different width up and down.
 */
export const DepthProfileStory: Story = {
  name: 'Depth profile',
  render: () => <DepthHarness />,
  play: async ({ canvasElement }) => {
    const output = await waitFor(
      () => {
        const element = canvasElement.querySelector('[data-testid="depth-profile"]');
        if (!element) throw new Error('No frame sampled yet');
        return element;
      },
      { timeout: 20_000 },
    );
    const p = JSON.parse(output.textContent ?? '{}') as DepthProfile;
    await expect(p.peak).toBeGreaterThan(0.25);
    await expect(p.rightRim - p.leftRim).toBeGreaterThan(80);
    // Light falls off with depth: lip > walls > throat.
    await expect(p.nearWall).toBeGreaterThan(p.midWall);
    await expect(p.centre).toBeLessThan(p.peak * 0.2);
    // Asymmetric silhouette.
    await expect(Math.abs(p.widthUpper - p.widthLower) / Math.max(p.widthUpper, p.widthLower)).toBeGreaterThan(0.1);
  },
};

function CleanupHarness() {
  const [mounted, setMounted] = useState(true);
  return (
    <div className="relative h-[700px] w-[1000px] bg-stage">
      {mounted && <Rift variant="hero" />}
      <Button className="absolute top-3 left-3" onClick={() => setMounted(false)}>
        Прибрати розлом
      </Button>
    </div>
  );
}

/** Unmounting the hero removes the canvas and releases the WebGL context (no leaked contexts). */
export const Cleanup: Story = {
  render: () => <CleanupHarness />,
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-rift-status="ready"]')).not.toBeNull(), { timeout: 20_000 });
    const element = canvasElement.querySelector('canvas') as HTMLCanvasElement;
    const gl = (element.getContext('webgl2') ?? element.getContext('webgl')) as WebGLRenderingContext;
    await expect(gl.isContextLost()).toBe(false);
    await userEvent.click(canvas.getByRole('button', { name: 'Прибрати розлом' }));
    await waitFor(() => expect(canvasElement.querySelector('canvas')).toBeNull());
    await waitFor(() => expect(gl.isContextLost()).toBe(true));
  },
};

function MetricsHarness() {
  const [info, setInfo] = useState<string | null>(null);
  return (
    <div className="relative h-dvh w-full bg-stage">
      <Rift variant="hero" onRenderInfo={(i) => setInfo(JSON.stringify(i))} />
      {info && (
        <output data-testid="render-info" className="absolute top-3 left-3 text-caption text-muted-foreground">
          {info}
        </output>
      )}
    </div>
  );
}

/** Renderer metrics reported by the hero (draw calls, triangles, init time, pixel ratio). */
export const RenderMetrics: Story = {
  name: 'Render metrics',
  render: () => <MetricsHarness />,
  play: async ({ canvasElement }) => {
    const output = await waitFor(
      () => {
        const element = canvasElement.querySelector('[data-testid="render-info"]');
        if (!element) throw new Error('No metrics yet');
        return element;
      },
      { timeout: 20_000 },
    );
    const info = JSON.parse(output.textContent ?? '{}') as { drawCalls: number; triangles: number };
    // Budget: one opaque tunnel + 2 lip ribbons + 2 fog veils.
    await expect(info.drawCalls).toBeLessThanOrEqual(6);
    await expect(info.triangles).toBeLessThan(20_000);
  },
};
