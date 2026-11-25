/*
 * Baked, tileable fractal noise for the Rift shaders. Evaluating fBm per pixel is the main cost of a
 * full-Stage shader (and dominates software WebGL); one small texture computed once replaces it
 * with a few filtered lookups. Pure TypeScript — unit-tested without WebGL.
 */
import { RIFT_SEED } from '../brand/rift/shape';

export interface BakedNoise {
  size: number;
  /** Lattice cells per tile of the first octave: one tile = `period` noise units. */
  period: number;
  /** Single channel, 0–255, row-major. */
  data: Uint8Array;
}

const hash = (x: number, y: number, seed: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Value noise on a lattice that wraps every `period` cells, in [0, 1]. */
function periodicNoise(x: number, y: number, period: number, seed: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (n: number) => ((n % period) + period) % period;
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);
  const y0 = wrap(iy);
  const y1 = wrap(iy + 1);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Tileable fBm baked into a square single-channel texture (each octave doubles the period). */
export function bakeNoise(size = 128, period = 8, octaves = 4, seed = RIFT_SEED): BakedNoise {
  const data = new Uint8Array(size * size);
  let norm = 0;
  for (let o = 0; o < octaves; o++) norm += 0.5 ** (o + 1);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let o = 0; o < octaves; o++) {
        const p = period * 2 ** o;
        sum += 0.5 ** (o + 1) * periodicNoise((x / size) * p, (y / size) * p, p, seed + o * 13);
      }
      data[y * size + x] = Math.round((sum / norm) * 255);
    }
  }
  return { size, period, data };
}
