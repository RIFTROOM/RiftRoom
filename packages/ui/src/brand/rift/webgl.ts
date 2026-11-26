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
  /** How the answer was obtained (diagnostics: `data-rift-probe`). */
  source?: 'worker' | 'main-thread' | 'inconclusive';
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

let cachedProbe: Promise<WebGLProbe> | null = null;

/** A probe that does not answer in time is itself a sign of CPU-rendered WebGL. */
const WORKER_TIMEOUT_MS = 10_000;

/**
 * The page's WebGL probe, asynchronous and cached: one throw-away context per page, however often the
 * hero remounts. It runs in a Web Worker with OffscreenCanvas, so even a software renderer (where a
 * context costs seconds) never blocks the main thread.
 *
 * - Worker answers → that answer.
 * - Worker exists but cannot tell (no WebGL in workers, error, no answer within 10 s) → treated as
 *   software rendering: the caller shows the cheap static Rift. A main-thread probe would block the
 *   page for seconds exactly on such machines, so it is not attempted.
 * - No Worker / OffscreenCanvas at all (old engines, test DOMs) → main-thread probe after the current task.
 */
export function probeWebGLAsync(): Promise<WebGLProbe> {
  cachedProbe ??=
    typeof Worker === 'function' && typeof OffscreenCanvas === 'function'
      ? probeInWorker().catch((): WebGLProbe => ({ supported: true, software: true, source: 'inconclusive' }))
      : new Promise<WebGLProbe>((resolve) => {
          setTimeout(() => resolve({ ...probeWebGL(), source: 'main-thread' }), 0);
        });
  return cachedProbe;
}

function probeInWorker(): Promise<WebGLProbe> {
  return new Promise<WebGLProbe>((resolve, reject) => {
    const worker = new Worker(new URL('./webgl-probe.worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => done(() => reject(new Error('timeout'))), WORKER_TIMEOUT_MS);
    function done(settle: () => void) {
      clearTimeout(timer);
      worker.terminate();
      settle();
    }
    worker.addEventListener('message', (event: MessageEvent<WebGLProbe & { unavailable?: boolean }>) => {
      const { unavailable, supported, software } = event.data;
      done(() => (unavailable || !supported ? reject(new Error('inconclusive')) : resolve({ supported, software, source: 'worker' })));
    });
    worker.addEventListener('error', () => done(() => reject(new Error('worker failed'))));
    worker.postMessage(null, []);
  });
}

/** Tests only: forget the cached probe. */
export function resetWebGLProbeCache() {
  cachedProbe = null;
}
