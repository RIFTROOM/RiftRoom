import { describe, expect, it } from 'vitest';
import { CAMERA } from '../brand/rift/shape';
import { MAX_FOV, MIN_DPR, QUALITY, fovFor, parseFocus, pixelRatioFor, viewOffsetFor } from './frame';

describe('pixelRatioFor — a pixel budget for a full-screen background', () => {
  it('never exceeds the device ratio or the tier cap', () => {
    expect(pixelRatioFor(800, 600, 1, QUALITY.high)).toBe(1);
    expect(pixelRatioFor(800, 600, 3, QUALITY.high)).toBe(QUALITY.high.maxDpr);
    expect(pixelRatioFor(800, 600, 2, QUALITY.balanced)).toBe(1);
    expect(pixelRatioFor(800, 600, 2, QUALITY.low)).toBe(0.75);
  });

  it.each([
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [3840, 2160],
  ])('%i×%i on a 2× screen stays within every tier budget', (width, height) => {
    for (const quality of Object.values(QUALITY)) {
      const dpr = pixelRatioFor(width, height, 2, quality);
      const pixels = width * dpr * height * dpr;
      expect(pixels).toBeLessThanOrEqual(quality.budget * 1.02 + (width * height * MIN_DPR * MIN_DPR));
      expect(dpr).toBeGreaterThanOrEqual(MIN_DPR);
    }
  });

  it('2560×1440 at "high" renders ≈ 1.07×, not 1.5×; declining lowers it, never below the minimum', () => {
    expect(pixelRatioFor(2560, 1440, 2, QUALITY.high)).toBeCloseTo(1.07, 2);
    expect(pixelRatioFor(2560, 1440, 2, QUALITY.high, 0.75)).toBeLessThan(pixelRatioFor(2560, 1440, 2, QUALITY.high));
    expect(pixelRatioFor(2560, 1440, 2, QUALITY.low, 0.1)).toBe(MIN_DPR);
  });

  it('survives nonsense input (zero size, invalid device ratio)', () => {
    for (const value of [pixelRatioFor(0, 0, Number.NaN, QUALITY.high), pixelRatioFor(-5, 10, 0, QUALITY.balanced)]) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(MIN_DPR);
    }
  });
});

describe('framing', () => {
  it('keeps the base field of view on landscape frames and widens it (bounded) on portrait ones', () => {
    expect(fovFor(16 / 9)).toBe(CAMERA.fov);
    expect(fovFor(390 / 844)).toBeGreaterThan(CAMERA.fov);
    expect(fovFor(0.1)).toBe(MAX_FOV);
    expect(fovFor(Number.NaN)).toBe(CAMERA.fov);
  });

  it('reads the focus from CSS, clamped; anything invalid is the centre', () => {
    expect(parseFocus('0.64')).toBe(0.64);
    expect(parseFocus(' 0.7 ')).toBe(0.7);
    expect(parseFocus('2')).toBe(0.8);
    expect(parseFocus('-1')).toBe(0.2);
    expect(parseFocus('')).toBe(0.5);
    expect(parseFocus(undefined)).toBe(0.5);
    expect(parseFocus('abc')).toBe(0.5);
  });

  it('shifts the view so the abyss sits at the focus (screen space, no shift at the centre)', () => {
    expect(viewOffsetFor(1000, 800, { x: 0.5, y: 0.5 })).toEqual({ x: 0, y: 0 });
    expect(viewOffsetFor(1000, 800, { x: 0.65, y: 0.5 })).toEqual({ x: -150, y: 0 });
  });
});
