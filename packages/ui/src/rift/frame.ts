/*
 * Framing of the full-screen Rift (Stage 4 PR D2.5): pixel budget, field of view and where the abyss
 * sits on screen. Pure functions — unit-tested without WebGL.
 */
import { CAMERA } from '../brand/rift/shape';
import type { RiftQualityLevel } from '../brand/rift/types';

export interface QualitySettings {
  /** Points on each torn contour. */
  segments: number;
  /** Rows from the edge outwards. */
  radial: number;
  /** Upper bound of the render pixel ratio (CSS px → drawing-buffer px). */
  maxDpr: number;
  /** Most drawing-buffer pixels per frame: a full-screen background must not cost like a 4K game. */
  budget: number;
  /** Frame cap while animated (the motion is slow; more frames would only cost power). */
  fps: number;
  antialias: boolean;
}

export const QUALITY: Record<RiftQualityLevel, QualitySettings> = {
  high: { segments: 240, radial: 12, maxDpr: 1.5, budget: 4_200_000, fps: 30, antialias: true },
  balanced: { segments: 180, radial: 10, maxDpr: 1, budget: 2_400_000, fps: 30, antialias: true },
  low: { segments: 120, radial: 8, maxDpr: 0.75, budget: 1_200_000, fps: 24, antialias: false },
};

/** Lowest pixel ratio ever used: below it the soft Rift turns into visible blocks. */
export const MIN_DPR = 0.5;

/**
 * Render pixel ratio for a frame: never above the device ratio or the tier's cap, and within the
 * tier's pixel budget (2560×1440 at "high" renders ≈ 1.07×, not 1.5×). The scene is soft by design,
 * so a lower ratio reads as atmosphere, not as blur of sharp detail. `decline` (0–1] scales it down
 * when the device cannot keep up.
 */
export function pixelRatioFor(width: number, height: number, deviceDpr: number, quality: QualitySettings, decline = 1): number {
  const area = Math.max(1, width) * Math.max(1, height);
  const byBudget = Math.sqrt(quality.budget / area);
  const device = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  const ratio = Math.min(quality.maxDpr, device, byBudget) * decline;
  return Math.round(Math.max(MIN_DPR, Math.min(quality.maxDpr, ratio)) * 100) / 100;
}

/** Below this aspect the camera widens its view so the tear still reads as a whole (portrait). */
export const NARROW_ASPECT = 1.3;
export const MAX_FOV = 58;

/** Vertical field of view for a frame aspect: narrow (portrait) frames see a wider slice. */
export function fovFor(aspect: number): number {
  if (!(aspect > 0) || aspect >= NARROW_ASPECT) return CAMERA.fov;
  const half = Math.atan((Math.tan((CAMERA.fov * Math.PI) / 360) * NARROW_ASPECT) / aspect);
  return Math.min(MAX_FOV, (half * 360) / Math.PI);
}

/** `--rift-focus-x` / `-y` as a fraction of the frame, clamped to [0.2, 0.8]; anything invalid → 0.5. */
export function parseFocus(value: string | null | undefined): number {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) ? Math.min(0.8, Math.max(0.2, n)) : 0.5;
}

/**
 * Camera view offset (px) that moves the centre of the scene to `focus` of the frame — a pure
 * screen-space shift (the same for every depth), so the tunnel is not skewed.
 */
export function viewOffsetFor(width: number, height: number, focus: { x: number; y: number }) {
  return { x: Math.round(-(focus.x - 0.5) * width) || 0, y: Math.round(-(focus.y - 0.5) * height) || 0 };
}
