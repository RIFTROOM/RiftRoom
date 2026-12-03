import { lazy, Suspense } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';

// Lazy import: Three.js is fetched only when this story renders (same pattern apps/web must use).
const RiftWebGLProbe = lazy(() => import('@riftroom/ui/rift-3d').then((m) => ({ default: m.RiftWebGLProbe })));

const meta = {
  title: 'Rift/WebGL smoke test',
  // Real WebGL: runs in the `--mode webgl` pass (vitest.config.ts), one file at a time.
  tags: ['webgl'],
  parameters: {
    docs: { description: { component: 'Proof of concept only. The real Infinite Rift is built in the Design System stage.' } },
  },
  render: () => (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Завантаження Three.js…</p>}>
      <RiftWebGLProbe />
    </Suspense>
  ),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Passes only if three + @react-three/fiber + @react-three/drei render on a real GPU (or SwiftShader on CI)
 * and the pixel read back from the WebGL framebuffer is the lit rift, not the black background.
 */
export const RendersOnGpu: Story = {
  play: async ({ canvasElement }) => {
    // Waits for the lazy Three.js chunk, the first GPU frames and the pixel read-back.
    const figure = await waitFor(
      () => {
        const element = canvasElement.querySelector<HTMLElement>('[data-webgl-status]');
        if (!element) throw new Error('RiftWebGLProbe has not mounted yet');
        if (element.dataset.webglStatus === 'pending') throw new Error('WebGL frame not sampled yet');
        return element;
      },
      { timeout: 15_000 },
    );

    const report = figure.querySelector('output')?.textContent ?? '';
    await expect(figure.dataset.webglStatus, report).toBe('rendered');

    const match = /rgba\((\d+), (\d+), (\d+), (\d+)\)/.exec(report);
    await expect(match, report).not.toBeNull();
    const [red, green, blue, alpha] = (match ?? []).slice(1).map(Number) as [number, number, number, number];
    await expect(alpha).toBe(255);
    // Lit by the rift core / glow: clearly brighter than the black clear colour.
    await expect(red + green + blue).toBeGreaterThan(150);
  },
};
