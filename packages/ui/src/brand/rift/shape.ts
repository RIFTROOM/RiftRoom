/*
 * Deterministic geometry of the Infinite Rift — "Torn Reality" (approved concept #1).
 * The single source of the silhouette for every variant (3D hero, 2.5D fallback / compact, brand
 * mark). Pure TypeScript, no Three.js, no randomness at render time.
 *
 * Model: black reality is a stack of torn sheets. Each sheet is a surface with a ragged hole; the
 * holes shrink and drift with depth, so through the front tear you see the edges of the deeper
 * tears, and in the middle — the abyss. A layer is described in *frame units*: the screen plane at
 * z = 0, where the visible frame spans y ∈ [-FRAME_HALF, FRAME_HALF]. World coordinates of a layer
 * are its frame coordinates divided by the perspective scale at its depth.
 */

export interface RiftPoint {
  x: number;
  y: number;
}

export interface RiftLayer {
  /** 0 = the front sheet, count − 1 = the farthest one. */
  index: number;
  /** 0 at the front, 1 at the far end. */
  depth: number;
  /** z in scene units (negative = into the screen). */
  z: number;
  /** Perspective scale at z: frame size = world size × scale. */
  scale: number;
  /** Centre of the hole, frame units. */
  centre: RiftPoint;
  /** Nominal semi-axes of the hole (before tearing), frame units. */
  radius: RiftPoint;
  /** Tilt of the hole, radians. */
  tilt: number;
  /** Closed ragged contour of the hole, counter-clockwise, frame units. */
  points: RiftPoint[];
}

export interface RiftLayerOptions {
  /** Points on each contour. */
  segments?: number;
  /** Shape seed. The brand uses the default; other seeds are for experiments only. */
  seed?: number;
  /** 0 = smooth silhouette (mark), 1 = full torn detail (hero). */
  detail?: number;
  /**
   * How differently each sheet is torn and placed (1 = the brand mark). The full-screen hero raises
   * it, so its many sheets read as overlapping, drifting walls rather than nested rings.
   */
  variation?: number;
}

export const RIFT_SEED = 7;
/** Number of torn sheets. Fixed for every quality level, so the silhouette never changes with it. */
export const RIFT_LAYERS = 7;
/**
 * The full-screen hero (3D scene and its 2.5D fallback, Stage 4 PR D2.5): more sheets and softer
 * tears than the brand mark — an organic tunnel of layered reality rather than shattered rock. The
 * mark and the compact glyph keep RIFT_LAYERS and full detail.
 */
export const RIFT_HERO_LAYERS = 11;
export const RIFT_HERO_DETAIL = 0.3;
export const RIFT_HERO_VARIATION = 2;
/** z of the farthest sheet. */
export const RIFT_DEPTH = 9;

/** Shared camera of the 3D scene and the 2.5D projection: on the z axis, looking into the screen. */
export const CAMERA = { distance: 5, fov: 34 } as const;
/** Height of the visible frame at z = 0, in scene units. */
export const FRAME_HEIGHT = 2 * CAMERA.distance * Math.tan((CAMERA.fov * Math.PI) / 360);
export const FRAME_HALF = FRAME_HEIGHT / 2;

const TAU = Math.PI * 2;

const hash2 = (x: number, y: number, seed: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth 2D value noise in [-1, 1]. */
export function noise2(x: number, y: number, seed: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
}

/** Fractal 2D noise in roughly [-1, 1]. */
export function fbm2(x: number, y: number, seed: number, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x * freq + o * 5.31, y * freq - o * 3.17, seed + o * 13);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/** Ridged noise in [0, 1]: sharp creases — the "torn" character of the edge. */
function ridged(x: number, y: number, seed: number) {
  const n = 1 - Math.abs(noise2(x, y, seed));
  return n * n;
}

/** Perspective scale of a plane at z (camera on the axis at CAMERA.distance). */
export function perspectiveScale(z: number) {
  return CAMERA.distance / (CAMERA.distance - z);
}

/** Depth placement: sheets are dense near the opening and stretch away into the abyss. */
export function layerZ(depth: number) {
  return -RIFT_DEPTH * depth ** 1.25;
}

/**
 * Nominal placement of the hole at a given depth (frame units). The front tear is huge and runs
 * off-frame in places; deeper tears shrink and drift up and to the right, so the abyss is off-centre.
 */
export function layerFrame(depth: number) {
  const ry = 0.42 + 0.94 * (1 - depth) ** 1.6;
  return {
    radius: { x: ry * (1.7 - 0.42 * depth), y: ry },
    centre: { x: -0.24 + 0.66 * depth ** 1.1, y: -0.12 + 0.36 * depth - 0.12 * depth * depth },
    tilt: -0.22 + 0.4 * depth,
  };
}

/**
 * Ragged radius multiplier of the hole along direction θ. Low frequencies drift continuously with
 * depth (a coherent tunnel); the torn detail is independent per sheet.
 */
function tear(theta: number, depth: number, index: number, seed: number, detail: number, variation = 1) {
  const cx = Math.cos(theta);
  const sy = Math.sin(theta);
  // Wide and narrow stretches of the opening: big lobes shared (with drift) between sheets.
  const lobes = fbm2(cx * 1.1 + depth * 1.6, sy * 1.1 - depth * 1.2, seed, 3);
  // Breaks and bays — different on every sheet, so the tears are not nested copies.
  const bays = fbm2(cx * 2.6 + index * 2.7, sy * 2.6 - index * 1.9, seed + 31, 3);
  // How torn this stretch is: some edges are long clean breaks, others shattered.
  const torn = Math.min(1, Math.max(0.15, 0.55 + fbm2(cx * 2 - index * 1.3, sy * 2 + index * 0.7, seed + 47, 2)));
  // Sharp creases (warped, so they do not repeat like teeth) and fine chips.
  const warp = 0.6 * noise2(cx * 3 + index, sy * 3 - index, seed + 53);
  const creases = ridged(cx * 6.5 + warp + index * 4.1, sy * 6.5 - warp + index * 3.3, seed + 57) - 0.45;
  const chips = fbm2(cx * 19 + index * 7.7, sy * 19 - index * 5.1, seed + 83, 2);
  return 1 + 0.3 * lobes + (0.16 + 0.14 * depth) * Math.sqrt(variation) * bays + detail * torn * (0.11 * creases + 0.04 * chips);
}

/** One torn sheet at `index` of `count`. */
export function riftLayer(index: number, count = RIFT_LAYERS, { segments = 220, seed = RIFT_SEED, detail = 1, variation = 1 }: RiftLayerOptions = {}): RiftLayer {
  const depth = count > 1 ? index / (count - 1) : 0;
  const z = layerZ(depth);
  const nominal = layerFrame(depth);
  // Each sheet is torn on its own: a little off the common axis, turned and stretched differently,
  // so the tears read as overlapping plates rather than concentric rings. The front sheet and the
  // abyss keep their nominal placement (composition).
  const free = Math.sin(Math.PI * depth);
  const j = (k: number) => noise2(index * 1.71 + k * 9.3, k * 2.9, seed + 211) * free * variation;
  const radius = { x: nominal.radius.x * (1 + 0.16 * j(1)), y: nominal.radius.y * (1 + 0.1 * j(2)) };
  const centre = { x: nominal.centre.x + 0.16 * nominal.radius.y * j(3), y: nominal.centre.y + 0.12 * nominal.radius.y * j(4) };
  const tilt = nominal.tilt + 0.22 * j(5);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const points: RiftPoint[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * TAU;
    const r = tear(theta, depth, index, seed, detail, variation);
    const ex = radius.x * r * Math.cos(theta);
    const ey = radius.y * r * Math.sin(theta);
    points.push({ x: centre.x + ex * cos - ey * sin, y: centre.y + ex * sin + ey * cos });
  }
  return { index, depth, z, scale: perspectiveScale(z), centre, radius, tilt, points };
}

/** All sheets, front to back. */
export function riftLayers(count = RIFT_LAYERS, options: RiftLayerOptions = {}): RiftLayer[] {
  return Array.from({ length: count }, (_, k) => riftLayer(k, count, options));
}

/** Frame → world coordinates of a point on a sheet (camera on the axis). */
export function toWorld(layer: Pick<RiftLayer, 'scale'>, p: RiftPoint): RiftPoint {
  return { x: p.x / layer.scale, y: p.y / layer.scale };
}

/** Signed area of a closed outline (positive = counter-clockwise). */
export function signedArea(points: readonly RiftPoint[]) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as RiftPoint;
    const b = points[(i + 1) % points.length] as RiftPoint;
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

/** SVG path data for a closed outline (SVG y points down). */
export function toPath(points: readonly RiftPoint[], precision = 4) {
  return toPolyline(points, precision) + 'Z';
}

/** Open SVG polyline through `points`. */
export function toPolyline(points: readonly RiftPoint[], precision = 4) {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(precision)} ${(-p.y).toFixed(precision)}`).join('');
}

/** Light along an edge, in [0, 1]: torn edges are lit unevenly. `u` ∈ [0, 1) runs around the hole. */
export function edgeLight(u: number, depth: number, seed = RIFT_SEED) {
  const theta = u * TAU;
  const n = fbm2(Math.cos(theta) * 1.6 + depth * 3.1, Math.sin(theta) * 1.6 - depth * 2.3, seed + 101, 3);
  return Math.min(1, Math.max(0, 0.5 + 0.95 * n));
}
