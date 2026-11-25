/*
 * Mesh data of the torn sheets (Torn Reality). Pure TypeScript, so it is unit-tested without WebGL;
 * RiftHeroScene wraps the arrays into one BufferGeometry (one draw call for all sheets).
 *
 * Each sheet is a polar grid between the ragged hole contour and a smooth outer ellipse far beyond
 * what is visible behind the sheet in front of it. Rows are dense at the edge (where the light and
 * detail are) and sparse outside (black surface).
 */
import { RIFT_SEED, edgeLight, fbm2, toWorld, type RiftLayer, type RiftPoint } from '../brand/rift/shape';

export interface SheetMeshData {
  /** xyz per vertex, world units. */
  positions: Float32Array;
  /** Distance from the torn edge, in units of the sheet's own hole size (0 = on the edge). */
  edge: Float32Array;
  /** Depth of the sheet: 0 front … 1 far. */
  depth: Float32Array;
  /** Position around the hole, [0, 1). */
  u: Float32Array;
  /** World xy of the sheet's hole centre — where the abyss (and its light) is for this sheet. */
  centre: Float32Array;
  /**
   * How strongly this stretch of the edge is lit (≥ 0): uneven light along the tear plus the cold key
   * from the lower right / upper left. Precomputed per column, so the fragment shader stays cheap.
   */
  light: Float32Array;
  index: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface SheetOptions {
  /** Rows from the edge outwards (≥ 2). */
  radial: number;
  seed?: number;
}

/** Outer boundary of a sheet, × its nominal hole radius. The front one covers ultra-wide frames. */
const FRONT_REACH = 2.6;
const REACH = 1.2;
const TAU = Math.PI * 2;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Light of an edge stretch: long bright runs, dark breaks, stronger towards the key directions. */
function stretchLight(u: number, depth: number, out: RiftPoint, seed: number) {
  const run = smoothstep(0.42, 0.95, edgeLight(u, depth, seed));
  const key = 0.45 * smoothstep(0.1, 0.95, out.x * 0.74 - out.y * 0.67) + 0.2 * smoothstep(0.3, 1, -out.x * 0.5 + out.y * 0.86);
  return run * run * 1.9 + 0.05 + key;
}

function outerPoint(layer: RiftLayer, theta: number, reach: number): RiftPoint {
  const ex = layer.radius.x * (1 + reach) * Math.cos(theta);
  const ey = layer.radius.y * (1 + reach) * Math.sin(theta);
  const c = Math.cos(layer.tilt);
  const s = Math.sin(layer.tilt);
  return toWorld(layer, { x: layer.centre.x + ex * c - ey * s, y: layer.centre.y + ex * s + ey * c });
}

export function buildSheets(layers: readonly RiftLayer[], { radial, seed = RIFT_SEED }: SheetOptions): SheetMeshData {
  const per = layers[0]?.points.length ?? 0;
  // One extra column closes each sheet: it repeats the first one with u = 1, so values that run
  // around the hole are never interpolated across the seam.
  const columns = per + 1;
  const rows = radial + 1;
  const vertexCount = layers.length * columns * rows;
  const positions = new Float32Array(vertexCount * 3);
  const edge = new Float32Array(vertexCount);
  const depth = new Float32Array(vertexCount);
  const u = new Float32Array(vertexCount);
  const centre = new Float32Array(vertexCount * 2);
  const light = new Float32Array(vertexCount);
  const index = new Uint32Array(layers.length * per * radial * 6);

  let v = 0;
  let t = 0;
  layers.forEach((layer, k) => {
    // World size of this hole: displacement and light falloff scale with it, so every sheet keeps
    // the same proportions however far away it is.
    const size = layer.radius.y / layer.scale;
    const c = toWorld(layer, layer.centre);
    const reach = k === 0 ? FRONT_REACH : REACH;
    const base = v;
    for (let i = 0; i < columns; i++) {
      const theta = (i / per) * TAU;
      const rim = toWorld(layer, layer.points[i % per] as RiftPoint);
      const outer = outerPoint(layer, theta, reach);
      // How the lip bends at this stretch of the edge: into the abyss (−) or towards the viewer (+).
      // The front sheet has more edges thrust forward; deeper sheets mostly fall away.
      const lip = fbm2(Math.cos(theta) * 2.2 + k * 3.3, Math.sin(theta) * 2.2 - k * 1.7, seed + 141, 3);
      const lipBias = k === 0 ? 0.1 : -0.12;
      const outLength = Math.hypot(rim.x - c.x, rim.y - c.y) || 1;
      const lit = stretchLight(i / per, layer.depth, { x: (rim.x - c.x) / outLength, y: (rim.y - c.y) / outLength }, seed);
      for (let j = 0; j < rows; j++) {
        const w = (j / radial) ** 2.4;
        let x = rim.x + (outer.x - rim.x) * w;
        let y = rim.y + (outer.y - rim.y) * w;
        const dist = Math.hypot(x - rim.x, y - rim.y) / size;
        // Fold the surface a little (not on the edge itself, so the silhouette stays exact): the
        // tear does not read as a radial pattern.
        const warp = 0.07 * size * Math.min(1, dist * 3);
        const wx = fbm2((x / size) * 1.3, (y / size) * 1.3, seed + 171, 2);
        const wy = fbm2((x / size) * 1.3 + 9.1, (y / size) * 1.3 - 4.3, seed + 173, 2);
        x += warp * wx;
        y += warp * wy;
        // Relief: the lip bends near the edge, chunky rock undulates everywhere, and the sheet
        // rises gently towards the viewer away from the tear (layered, not flat planes).
        const fall = Math.exp(-dist / 0.12);
        const lipZ = size * fall * (0.3 * lip + lipBias);
        const rock = size * (0.055 * fbm2((x / size) * 2.6, (y / size) * 2.6, seed + 191, 4) + 0.03 * fbm2((x / size) * 7, (y / size) * 7, seed + 197, 2) * (1 - fall));
        const rise = size * 0.1 * Math.min(dist, 2.5);
        positions[v * 3] = x;
        positions[v * 3 + 1] = y;
        positions[v * 3 + 2] = layer.z + lipZ + rock + rise;
        edge[v] = dist;
        depth[v] = layer.depth;
        u[v] = i / per;
        centre[v * 2] = c.x;
        centre[v * 2 + 1] = c.y;
        light[v] = lit;
        v++;
      }
    }
    // Quads between (i, j) and (i + 1, j + 1), wound so the sheets face the camera (+z).
    for (let i = 0; i < per; i++) {
      for (let j = 0; j < radial; j++) {
        const a = base + i * rows + j;
        const b = base + (i + 1) * rows + j;
        index.set([a, a + 1, b, b, a + 1, b + 1], t);
        t += 6;
      }
    }
  });

  return { positions, edge, depth, u, centre, light, index, vertexCount, triangleCount: index.length / 3 };
}
