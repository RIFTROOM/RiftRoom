import { describe, expect, it } from 'vitest';
import { FRAME_HALF, RIFT_HERO_DETAIL, RIFT_HERO_LAYERS, RIFT_HERO_VARIATION, RIFT_LAYERS, riftLayers, signedArea, toWorld } from '../brand/rift/shape';
import { bakeNoise } from './noise';
import { buildSheets } from './sheets';

const SEGMENTS = 64;
const RADIAL = 8;
const layers = riftLayers(RIFT_LAYERS, { segments: SEGMENTS });
const mesh = buildSheets(layers, { radial: RADIAL });
const columns = SEGMENTS + 1;
const rows = RADIAL + 1;
const vertex = (k: number, i: number, j: number) => (k * columns + i) * rows + j;
/** Mean z of a sheet's torn edge. */
const meanZ = (k: number) => {
  let sum = 0;
  for (let i = 0; i < columns; i++) sum += mesh.positions[vertex(k, i, 0) * 3 + 2] as number;
  return sum / columns;
};

describe('torn sheet mesh', () => {
  it('is deterministic', () => {
    expect(buildSheets(layers, { radial: RADIAL })).toEqual(mesh);
  });

  it('has the expected size (one draw call for every sheet)', () => {
    expect(mesh.vertexCount).toBe(RIFT_LAYERS * columns * rows);
    expect(mesh.triangleCount).toBe(RIFT_LAYERS * SEGMENTS * RADIAL * 2);
    expect(mesh.positions).toHaveLength(mesh.vertexCount * 3);
  });

  it('contains only finite values and valid indices', () => {
    for (const array of [mesh.positions, mesh.edge, mesh.depth, mesh.u, mesh.centre, mesh.light]) {
      expect(array.every(Number.isFinite)).toBe(true);
    }
    expect(mesh.edge.every((e) => e >= 0)).toBe(true);
    expect(mesh.light.every((l) => l >= 0)).toBe(true);
    expect(mesh.index.every((i) => i < mesh.vertexCount)).toBe(true);
  });

  it('starts every sheet exactly on its torn edge and closes it (u runs 0 → 1)', () => {
    layers.forEach((layer, k) => {
      const v = vertex(k, 5, 0);
      const rim = toWorld(layer, layer.points[5] as { x: number; y: number });
      expect(mesh.positions[v * 3]).toBeCloseTo(rim.x, 4);
      expect(mesh.positions[v * 3 + 1]).toBeCloseTo(rim.y, 4);
      expect(mesh.edge[v]).toBe(0);
      expect(mesh.u[vertex(k, 0, 0)]).toBe(0);
      expect(mesh.u[vertex(k, SEGMENTS, 0)]).toBe(1);
      expect(mesh.positions[vertex(k, SEGMENTS, 0) * 3]).toBeCloseTo(mesh.positions[vertex(k, 0, 0) * 3] as number, 5);
    });
  });

  it('the front sheet covers an ultra-wide frame; deeper sheets lie behind it', () => {
    // The outer boundary of the front sheet encloses the corners of a 3.5 : 1 frame.
    const outer = Array.from({ length: SEGMENTS }, (_, i) => ({
      x: mesh.positions[vertex(0, i, RADIAL) * 3] as number,
      y: mesh.positions[vertex(0, i, RADIAL) * 3 + 1] as number,
    }));
    const inside = (x: number, y: number) => {
      let hit = false;
      for (let i = 0, j = outer.length - 1; i < outer.length; j = i++) {
        const [a, b] = [outer[i], outer[j]] as [{ x: number; y: number }, { x: number; y: number }];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
      }
      return hit;
    };
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      expect(inside(sx * FRAME_HALF * 3.5, sy * FRAME_HALF)).toBe(true);
    }
    for (let k = 1; k < RIFT_LAYERS; k++) expect(meanZ(k)).toBeLessThan(meanZ(k - 1));
  });

  it('faces the camera: triangles are wound towards +z (no folded surface)', () => {
    let facing = 0;
    for (let t = 0; t < mesh.index.length; t += 3) {
      const [a, b, c] = [mesh.index[t], mesh.index[t + 1], mesh.index[t + 2]] as [number, number, number];
      const p = (i: number, axis: number) => mesh.positions[i * 3 + axis] as number;
      const cross = (p(b, 0) - p(a, 0)) * (p(c, 1) - p(a, 1)) - (p(b, 1) - p(a, 1)) * (p(c, 0) - p(a, 0));
      if (cross > 0) facing++;
    }
    expect(facing).toBe(mesh.triangleCount);
  });
});

describe('baked noise texture', () => {
  const noise = bakeNoise(64, 8, 4);
  const at = (x: number, y: number) => noise.data[y * noise.size + x] as number;

  it('is deterministic and fills the 0–255 range around the middle', () => {
    expect(bakeNoise(64, 8, 4)).toEqual(noise);
    expect(noise.data).toHaveLength(64 * 64);
    const values = Array.from(noise.data);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean).toBeGreaterThan(90);
    expect(mean).toBeLessThan(165);
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(80);
  });

  it('tiles seamlessly: the last row / column continues into the first', () => {
    let wrapGap = 0;
    let innerGap = 0;
    for (let i = 0; i < noise.size; i++) {
      wrapGap += Math.abs(at(noise.size - 1, i) - at(0, i)) + Math.abs(at(i, noise.size - 1) - at(i, 0));
      innerGap += Math.abs(at(noise.size / 2 - 1, i) - at(noise.size / 2, i)) + Math.abs(at(i, noise.size / 2 - 1) - at(i, noise.size / 2));
    }
    // Across the wrap the texture changes no more than between any two neighbouring texels.
    expect(wrapGap).toBeLessThan(innerGap * 1.6 + 1);
  });
});

describe('full-screen hero sheets (Stage 4 PR D2.5)', () => {
  const hero = riftLayers(RIFT_HERO_LAYERS, { segments: 120, detail: RIFT_HERO_DETAIL, variation: RIFT_HERO_VARIATION });
  const heroMesh = buildSheets(hero, { radial: 8 });

  it('more sheets than the mark, every contour valid (counter-clockwise), every value finite', () => {
    expect(hero).toHaveLength(RIFT_HERO_LAYERS);
    expect(RIFT_HERO_LAYERS).toBeGreaterThan(RIFT_LAYERS);
    for (const layer of hero) expect(signedArea(layer.points)).toBeGreaterThan(0);
    for (const array of [heroMesh.positions, heroMesh.edge, heroMesh.light]) expect(array.every(Number.isFinite)).toBe(true);
  });

  it('recedes into the abyss: every sheet lies behind the one in front', () => {
    for (let k = 1; k < hero.length; k++) expect((hero[k] as (typeof hero)[number]).z).toBeLessThan((hero[k - 1] as (typeof hero)[number]).z);
  });

  it('sheets are not nested copies: centres and tilts of neighbours differ (no concentric rings)', () => {
    let shifted = 0;
    for (let k = 2; k < hero.length - 1; k++) {
      const a = hero[k - 1] as (typeof hero)[number];
      const b = hero[k] as (typeof hero)[number];
      if (Math.abs(a.tilt - b.tilt) > 0.05 || Math.hypot(a.centre.x - b.centre.x, a.centre.y - b.centre.y) > 0.03) shifted++;
    }
    expect(shifted).toBeGreaterThanOrEqual(hero.length - 4);
  });
});
