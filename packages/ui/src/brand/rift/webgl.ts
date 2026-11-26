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

export interface WebGLProbe {
  supported: boolean;
  /** WebGL is emulated on the CPU (no GPU): the scene should be as cheap as possible. */
  software: boolean;
}

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

type ProbeContext = Pick<WebGLRenderingContext, 'getParameter' | 'getExtension' | 'RENDERER'>;
type ProbeCanvas = { getContext: (id: 'webgl2' | 'webgl') => unknown };

/**
 * One throw-away context: is WebGL available, and is it a software renderer? The context is
 * released right away so it does not count against the browser's context limit.
 */
export function probeWebGL(createCanvas: () => ProbeCanvas = () => document.createElement('canvas')): WebGLProbe {
  try {
    const canvas = createCanvas();
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as ProbeContext | null;
    if (!gl) return { supported: false, software: false };
    let renderer = String(gl.getParameter(gl.RENDERER) ?? '');
    // Chrome and Safari mask RENDERER ("WebKit WebGL"); only then ask for the unmasked name
    // (the extension is deprecated in Firefox, which reports the real renderer anyway).
    if (!SOFTWARE_RENDERER.test(renderer)) {
      const info = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
      if (info) renderer += ` ${String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? '')}`;
    }
    (gl.getExtension('WEBGL_lose_context') as { loseContext: () => void } | null)?.loseContext();
    return { supported: true, software: SOFTWARE_RENDERER.test(renderer) };
  } catch {
    return { supported: false, software: false };
  }
}
