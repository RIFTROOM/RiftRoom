import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Spy on the lazy 3D chunk: it must not even be requested when the hero cannot use WebGL.
const sceneLoaded = vi.fn();
vi.mock('../../rift/RiftHeroScene', () => {
  sceneLoaded();
  return { default: () => null };
});

const { Rift } = await import('./Rift');
const { riftOutline, riftRings, outlineNormals, HALF_HEIGHT } = await import('./shape');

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

describe('Rift geometry', () => {
  it('is deterministic — the same silhouette on every render', () => {
    expect(riftOutline()).toEqual(riftOutline());
  });

  it('is asymmetric: a curved (S-shaped) midline and the widest point off the middle', () => {
    const points = riftOutline({ segments: 80 });
    const half = points.length / 2;
    const rows = points.slice(0, half).map((p, i) => {
      const r = points[points.length - 1 - i] as { x: number };
      return { mid: (p.x + r.x) / 2, width: r.x - p.x };
    });
    const mids = rows.map((r) => r.mid);
    const mean = mids.reduce((a, b) => a + b, 0) / mids.length;
    const spread = Math.sqrt(mids.reduce((a, m) => a + (m - mean) ** 2, 0) / mids.length);
    expect(spread).toBeGreaterThan(0.03);
    const widest = rows.reduce((best, r, i) => (r.width > (rows[best]?.width ?? 0) ? i : best), 0);
    expect(Math.abs(widest / rows.length - 0.5)).toBeGreaterThan(0.05);
  });

  it('closes into sharp tips that extend past the visible frame', () => {
    const points = riftOutline({ segments: 64 });
    const top = points[0];
    expect(top?.y).toBeCloseTo(HALF_HEIGHT, 5);
    expect(Math.abs((points[0]?.x ?? 0) - (points[points.length - 1]?.x ?? 0))).toBeLessThan(1e-6);
  });

  it('converges with depth: deeper rings are narrower and farther away', () => {
    const rings = riftRings(6);
    // Area of the opening (shoelace) — the spine drifts sideways with depth, so a bounding box would lie.
    const area = (ring: (typeof rings)[number]) =>
      Math.abs(ring.points.reduce((sum, p, i) => {
        const q = ring.points[(i + 1) % ring.points.length] as { x: number; y: number };
        return sum + p.x * q.y - q.x * p.y;
      }, 0)) / 2;
    for (let k = 1; k < rings.length; k++) {
      expect(area(rings[k] as (typeof rings)[number])).toBeLessThan(area(rings[k - 1] as (typeof rings)[number]));
      expect((rings[k] as (typeof rings)[number]).z).toBeLessThan((rings[k - 1] as (typeof rings)[number]).z);
    }
  });

  it('produces unit normals', () => {
    for (const n of outlineNormals(riftOutline({ segments: 24 }), 2)) expect(Math.hypot(n.x, n.y)).toBeCloseTo(1, 5);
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
