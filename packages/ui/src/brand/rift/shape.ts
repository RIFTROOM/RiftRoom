/*
 * Deterministic geometry of the Infinite Rift — the single source of the silhouette for every
 * variant (3D hero, 2.5D fallback / compact, brand mark). Pure TypeScript, no Three.js.
 *
 * Local units: the opening spans y ∈ [-HALF_HEIGHT, HALF_HEIGHT] (tips beyond ±1 so the hero can
 * run off the Stage); x is centred on an S-shaped spine. A "ring" is the outline of the opening at a
 * given depth ∈ [0, 1]: 0 is the torn edge of reality, 1 the far throat of the abyss.
 */

export interface RiftPoint {
  x: number;
  y: number;
}

export interface RiftRing {
  /** 0 at the opening, 1 at the far end. */
  depth: number;
  /** z in scene units (negative = into the screen). */
  z: number;
  /** Closed outline, left edge top → bottom then right edge bottom → top. */
  points: RiftPoint[];
}

export interface RiftOutlineOptions {
  /** Points per side (total = 2 × segments). */
  segments?: number;
  /** Shape seed. The brand uses the default; other seeds are for experiments only. */
  seed?: number;
  /** 0 = smooth silhouette (mark), 1 = full organic edge detail (hero). */
  detail?: number;
  /** 0 = opening, 1 = throat. */
  depth?: number;
}

export const RIFT_SEED = 7;
export const HALF_HEIGHT = 1.8;
/** z of the far throat. Depth spacing grows with distance (perspective reads as "endless"). */
export const RIFT_DEPTH = 11;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth 1D value noise in [-1, 1]. */
function noise1(x: number, seed: number) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i + seed * 17.31);
  const b = hash(i + 1 + seed * 17.31);
  return (a + (b - a) * u) * 2 - 1;
}

/** Fractal noise in roughly [-1, 1]. */
export function fbm1(x: number, seed: number, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise1(x * freq, seed + o * 3.7);
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

/** Asymmetric profile: widest a little above the middle, long sharp tips. */
function profile(t: number) {
  const a = 0.82;
  const b = 1.22;
  const peakT = a / (a + b);
  const peak = peakT ** a * (1 - peakT) ** b;
  return (t ** a * (1 - t) ** b) / peak;
}

/** S-shaped spine; it also drifts sideways with depth so the throat is not straight behind the opening. */
function spine(t: number, depth: number, seed: number) {
  return (
    0.2 * Math.sin(3.1 * t + 0.55) -
    0.07 +
    0.045 * Math.sin(7.3 * t + 1.9) +
    0.05 * fbm1(t * 2.2, seed + 11) +
    depth * (0.32 * Math.sin(2.1 * t + 2.4) - 0.1)
  );
}

export function riftOutline({ segments = 96, seed = RIFT_SEED, detail = 1, depth = 0 }: RiftOutlineOptions = {}): RiftPoint[] {
  // Deeper rings are narrower and a little shorter: the walls converge towards a far, dark slit.
  const narrowing = (1 - depth) ** 1.25 * 0.86 + 0.14 * (1 - depth);
  const shortening = 1 - 0.38 * depth ** 0.9;
  const baseWidth = 0.47;

  const left: RiftPoint[] = [];
  const right: RiftPoint[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const y = (HALF_HEIGHT - 2 * HALF_HEIGHT * t) * shortening;
    const w = baseWidth * profile(t) * narrowing;
    const cx = spine(t, depth, seed);
    // The two lips open by different amounts and in different places.
    const leftLip = 1.05 + 0.42 * fbm1(t * 3.1 + depth * 1.7, seed + 1);
    const rightLip = 0.72 + 0.38 * fbm1(t * 2.7 - depth * 1.3, seed + 5);
    // Organic, torn edge — fine detail scales with the local width so the tips stay clean.
    const tear = (s: number) => detail * Math.sqrt(w) * (0.045 * fbm1(t * 34 + depth * 9, s) + 0.02 * fbm1(t * 91, s + 2));
    left.push({ x: cx - w * leftLip - tear(seed + 21), y });
    right.push({ x: cx + w * rightLip + tear(seed + 37), y });
  }
  return [...left, ...right.toReversed()];
}

/** Depth placement of ring k of n: denser near the opening, stretching away into the abyss. */
export function ringZ(depth: number) {
  return -RIFT_DEPTH * depth ** 1.45;
}

export function riftRings(count: number, options: Omit<RiftOutlineOptions, 'depth'> = {}): RiftRing[] {
  return Array.from({ length: count }, (_, k) => {
    const depth = k / (count - 1);
    return { depth, z: ringZ(depth), points: riftOutline({ ...options, depth }) };
  });
}

/** Outward unit normals of a closed outline (for the glowing lip around the opening), averaged over ±`smooth` neighbours. */
export function outlineNormals(points: readonly RiftPoint[], smooth = 0): RiftPoint[] {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i] as RiftPoint;
    const b = points[(i + 1) % n] as RiftPoint;
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area > 0 ? 1 : -1;
  return points.map((_, i) => {
    const prev = points[(i - 1 - smooth + n) % n] as RiftPoint;
    const next = points[(i + 1 + smooth) % n] as RiftPoint;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: (sign * dy) / len, y: (-sign * dx) / len };
  });
}

/** Perspective projection used by the 2.5D layers so they match the 3D camera. */
export const CAMERA = { distance: 5.0, offsetX: 0.22, offsetY: 0.04, fov: 34 } as const;
/** Height of the visible frame at the opening (z = 0), in scene units — shared by 2.5D and 3D. */
export const FRAME_HEIGHT = 2 * CAMERA.distance * Math.tan((CAMERA.fov * Math.PI) / 360);

export function projectRing(ring: RiftRing): RiftPoint[] {
  const scale = CAMERA.distance / (CAMERA.distance - ring.z);
  return ring.points.map((p) => ({
    x: (p.x - CAMERA.offsetX) * scale + CAMERA.offsetX * 0.35,
    y: (p.y - CAMERA.offsetY) * scale,
  }));
}

/** SVG path data for a closed outline. */
export function toPath(points: readonly RiftPoint[], precision = 4) {
  return (
    points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(precision)} ${(-p.y).toFixed(precision)}`)
      .join('') + 'Z'
  );
}
