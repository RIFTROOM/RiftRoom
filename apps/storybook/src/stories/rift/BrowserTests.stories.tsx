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
  // Real WebGL: runs in the `--mode webgl` pass (vitest.config.ts), one file at a time.
  tags: ['webgl'],
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

interface DepthProfile {
  /** Brightest pixel (luminance 0–1). */
  peak: number;
  /** Share of clearly lit pixels: the composition must stay mostly black. */
  litShare: number;
  /** Share of the frame height between the highest and lowest lit pixel. */
  verticalSpan: number;
  /** Mean luminance of the darkest region in the middle of the frame — the abyss. */
  abyss: number;
  /** Lit edges crossed along the middle row: several sheets one behind another. */
  edgesAcross: number;
  /** Mean |L(x) − L(mirrored x)| / mean L: 0 would be a mirror-symmetric picture. */
  asymmetry: number;
}

const lum = (px: Uint8Array, i: number) => (0.2126 * (px[i] ?? 0) + 0.7152 * (px[i + 1] ?? 0) + 0.0722 * (px[i + 2] ?? 0)) / 255;

function analyse(frame: RiftFrameSample): DepthProfile {
  const { width, height, pixels } = frame;
  // readPixels rows are bottom-up; orientation does not matter for these measures except the row index.
  const at = (x: number, y: number) => lum(pixels, (y * width + x) * 4);
  let peak = 0;
  let lit = 0;
  let total = 0;
  let top = height;
  let bottom = -1;
  let diff = 0;
  let sum = 0;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const v = at(x, y);
      peak = Math.max(peak, v);
      total++;
      if (v > 0.2) lit++;
      if (v > 0.15) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      diff += Math.abs(v - at(width - 1 - x, y));
      sum += v;
    }
  }
  // Darkest 8 % box within the central 60 % of the frame.
  const box = Math.round(Math.min(width, height) * 0.08);
  let abyss = 1;
  for (let y = Math.round(height * 0.2); y + box < height * 0.8; y += box / 2) {
    for (let x = Math.round(width * 0.2); x + box < width * 0.8; x += box / 2) {
      let s = 0;
      let n = 0;
      for (let yy = y; yy < y + box; yy += 2) {
        for (let xx = x; xx < x + box; xx += 2) {
          s += at(xx, Math.round(yy));
          n++;
        }
      }
      abyss = Math.min(abyss, s / n);
    }
  }
  // Rising crossings of the lit threshold (with hysteresis) along the middle row.
  const row = Math.round(height / 2);
  let edgesAcross = 0;
  let on = false;
  for (let x = 0; x < width; x++) {
    const v = at(x, row);
    if (!on && v > 0.12) {
      on = true;
      edgesAcross++;
    } else if (on && v < 0.05) on = false;
  }
  return {
    peak,
    litShare: lit / total,
    verticalSpan: bottom >= top ? (bottom - top) / height : 0,
    abyss,
    edgesAcross,
    asymmetry: sum > 0 ? diff / sum : 0,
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
 * Torn Reality, measured on the rendered frame: lit torn edges of several sheets one behind another,
 * a near-black abyss, a mostly black composition, the Rift dominating the frame height, no mirror
 * symmetry.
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
    await expect(p.peak).toBeGreaterThan(0.3);
    await expect(p.litShare).toBeGreaterThan(0.002);
    await expect(p.litShare).toBeLessThan(0.2);
    await expect(p.verticalSpan).toBeGreaterThan(0.65);
    await expect(p.abyss).toBeLessThan(0.03);
    await expect(p.edgesAcross).toBeGreaterThanOrEqual(4);
    await expect(p.asymmetry).toBeGreaterThan(0.3);
  },
};

function CleanupHarness() {
  const [mounted, setMounted] = useState(true);
  return (
    <div className="relative h-[700px] w-[1000px] bg-stage">
      {mounted && <Rift variant="hero" quality="balanced" />}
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
      <Rift variant="hero" quality="balanced" onRenderInfo={(i) => setInfo(JSON.stringify(i))} />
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
    // Budget: every torn sheet in one opaque mesh + the abyss + every veil of mist in one mesh.
    await expect(info.drawCalls).toBeLessThanOrEqual(3);
    await expect(info.triangles).toBeLessThan(50_000);
  },
};
