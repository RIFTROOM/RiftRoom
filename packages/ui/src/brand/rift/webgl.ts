export type WebGLSupport =
  | { supported: true; version: 'webgl2' | 'webgl' }
  | { supported: false; reason: string };

type CanvasLike = Pick<HTMLCanvasElement, 'getContext'>;

/**
 * Detects whether the browser can create a WebGL context before mounting a Three.js canvas.
 * The Rift falls back to a non-WebGL rendering when this returns `supported: false`.
 */
export function detectWebGL(createCanvas: () => CanvasLike = () => document.createElement('canvas')): WebGLSupport {
  try {
    const canvas = createCanvas();
    if (canvas.getContext('webgl2')) return { supported: true, version: 'webgl2' };
    if (canvas.getContext('webgl')) return { supported: true, version: 'webgl' };
    return { supported: false, reason: 'WebGL context is not available' };
  } catch (error) {
    return { supported: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
