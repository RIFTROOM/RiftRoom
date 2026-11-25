import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Spy on the lazy 3D chunk: it must not even be requested when the hero cannot use WebGL.
const sceneLoaded = vi.fn();
vi.mock('../../rift/RiftHeroScene', () => {
  sceneLoaded();
  return { default: () => null };
});

const { Rift } = await import('./Rift');
const { FRAME_HALF, RIFT_LAYERS, edgeLight, riftLayer, riftLayers, signedArea } = await import('./shape');

const setReducedMotion = (reduce: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  sceneLoaded.mockClear();
});

describe('Rift geometry (Torn Reality)', () => {
  it('is deterministic — the same torn sheets on every render', () => {
    expect(riftLayers()).toEqual(riftLayers());
    expect(riftLayer(3, RIFT_LAYERS, { segments: 40 })).toEqual(riftLayer(3, RIFT_LAYERS, { segments: 40 }));
  });

  it('produces only finite coordinates (no NaN / Infinity) for any seed and detail', () => {
    for (const seed of [1, 7, 42, 1234]) {
      for (const detail of [0, 0.5, 1]) {
        for (const layer of riftLayers(RIFT_LAYERS, { segments: 48, seed, detail })) {
          const values = [layer.z, layer.scale, layer.depth, layer.tilt, layer.centre.x, layer.centre.y, layer.radius.x, layer.radius.y];
          for (const p of layer.points) values.push(p.x, p.y);
          expect(values.every(Number.isFinite)).toBe(true);
        }
      }
    }
  });

  it('every hole is a valid closed contour: counter-clockwise and star-shaped around its centre', () => {
    for (const layer of riftLayers(RIFT_LAYERS, { segments: 120 })) {
      expect(signedArea(layer.points)).toBeGreaterThan(0);
      const angles = layer.points.map((p) => Math.atan2(p.y - layer.centre.y, p.x - layer.centre.x));
      let turns = 0;
      for (let i = 0; i < angles.length; i++) {
        let step = (angles[(i + 1) % angles.length] as number) - (angles[i] as number);
        if (step < -Math.PI) step += 2 * Math.PI;
        if (step > Math.PI) step -= 2 * Math.PI;
        expect(step).toBeGreaterThan(0);
        turns += step;
      }
      expect(turns).toBeCloseTo(2 * Math.PI, 6);
    }
  });

  it('sheets recede into the abyss: farther, smaller on screen, ordered front to back', () => {
    const layers = riftLayers();
    for (let k = 1; k < layers.length; k++) {
      const [prev, cur] = [layers[k - 1], layers[k]] as [(typeof layers)[number], (typeof layers)[number]];
      expect(cur.z).toBeLessThan(prev.z);
      expect(cur.scale).toBeLessThan(prev.scale);
      expect(signedArea(cur.points)).toBeLessThan(signedArea(prev.points));
    }
  });

  it('dominates the Stage: the front tear spans most of the frame height and runs off-frame', () => {
    const front = riftLayers()[0]?.points ?? [];
    const ys = front.map((p) => p.y);
    const visible = Math.min(Math.max(...ys), FRAME_HALF) - Math.max(Math.min(...ys), -FRAME_HALF);
    expect(visible / (2 * FRAME_HALF)).toBeGreaterThan(0.65);
    expect(front.some((p) => Math.abs(p.y) > FRAME_HALF || Math.abs(p.x) > FRAME_HALF * 1.3)).toBe(true);
  });

  it('is asymmetric: the abyss is off-centre and no tear mirrors itself', () => {
    const layers = riftLayers(RIFT_LAYERS, { segments: 90 });
    const abyss = layers[layers.length - 1] as (typeof layers)[number];
    expect(Math.hypot(abyss.centre.x, abyss.centre.y)).toBeGreaterThan(0.15);
    for (const layer of layers) {
      // Mean distance from the mirrored contour (x → 2·cx − x) to the contour itself.
      const mirrored = layer.points.map((p) => ({ x: 2 * layer.centre.x - p.x, y: p.y }));
      const gap = mirrored.reduce((sum, m) => sum + Math.min(...layer.points.map((p) => Math.hypot(p.x - m.x, p.y - m.y))), 0) / mirrored.length;
      expect(gap / layer.radius.y).toBeGreaterThan(0.04);
    }
  });

  it('lights the edges unevenly, within [0, 1]', () => {
    const samples = Array.from({ length: 64 }, (_, i) => edgeLight(i / 64, 0.3));
    expect(samples.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.4);
  });
});

describe('<Rift>', () => {
  it('mark: an image with a name when meaningful, hidden when decorative', () => {
    const { container } = render(
      <>
        <Rift variant="mark" decorative={false} label="RIFTROOM" />
        <Rift variant="mark" />
      </>,
    );
    expect(screen.getByRole('img', { name: 'RIFTROOM' })).toBeTruthy();
    expect(container.querySelectorAll('[data-slot="rift-mark"][aria-hidden="true"]')).toHaveLength(1);
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('compact: lightweight SVG, decorative by default, no 3D chunk', () => {
    const { container } = render(<Rift variant="compact" />);
    expect(container.querySelector('[data-slot="rift-layered"]')).toBeTruthy();
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(sceneLoaded).not.toHaveBeenCalled();
  });

  it('hero without WebGL: 2.5D fallback, the Three.js chunk is never requested', () => {
    const { container } = render(<Rift variant="hero" />);
    const rift = container.querySelector<HTMLElement>('[data-slot="rift"]');
    expect(rift?.dataset.riftRenderer).toBe('svg');
    expect(rift?.dataset.riftStatus).toBe('fallback');
    expect(container.querySelectorAll('[data-slot="rift-layered"] path').length).toBeGreaterThan(10);
    expect(sceneLoaded).not.toHaveBeenCalled();
  });

  it('reduced motion makes the Rift static; otherwise it breathes', () => {
    setReducedMotion(true);
    const { container, unmount } = render(<Rift variant="hero" />);
    expect(container.querySelector<HTMLElement>('[data-slot="rift"]')?.dataset.riftAnimated).toBe('false');
    expect(container.querySelector('.animate-rift-breathe')).toBeNull();
    unmount();

    setReducedMotion(false);
    const moving = render(<Rift variant="hero" />);
    expect(moving.container.querySelector<HTMLElement>('[data-slot="rift"]')?.dataset.riftAnimated).toBe('true');
    expect(moving.container.querySelector('.animate-rift-breathe')).toBeTruthy();
  });

  it('forced colors: the decorative hero / compact hide, the mark switches to system colours', () => {
    const { container } = render(
      <>
        <Rift variant="hero" />
        <Rift variant="mark" />
      </>,
    );
    expect(container.querySelector('[data-slot="rift"]')?.className).toContain('forced-colors:hidden');
    expect(container.querySelector('[data-slot="rift-mark"] path')?.getAttribute('class')).toContain('forced-colors:fill-[CanvasText]');
  });
});
