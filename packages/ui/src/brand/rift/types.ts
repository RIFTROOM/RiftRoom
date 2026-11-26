export type RiftQualityLevel = 'high' | 'balanced' | 'low';

export interface RiftRenderInfo {
  drawCalls: number;
  triangles: number;
  /** Mount → second rendered frame, ms. */
  initMs: number;
  webgl2: boolean;
  dpr: number;
}
