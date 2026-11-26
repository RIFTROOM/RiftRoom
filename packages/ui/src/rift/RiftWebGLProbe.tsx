import { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { ThreeElements } from '@react-three/fiber';
import { detectWebGL } from './webgl';

// @react-three/fiber augments React's JSX namespace (<mesh>, <planeGeometry> …) from its own location.
// Under npm `install-strategy=linked` the fiber package in node_modules/.store has no @types/react next
// to it, so that augmentation does not reach consumers. Re-declare it where 'react' resolves to this
// workspace's @types/react. Kept in this file so every consumer that compiles it gets the types.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

export type WebGLProbeReport =
  | { status: 'rendered'; version: 'webgl2' | 'webgl'; renderer: string; centerPixel: [number, number, number, number] }
  | { status: 'unsupported'; reason: string };

// Proof-of-concept colours (Cyan Ion, DESIGN D-1): sRGB approximations of --rift-core / --rift-glow.
// Three.js needs concrete colours, not CSS variables.
const RIFT_CORE = '#e3fbff';
const RIFT_GLOW = '#39ddf0';
const SAMPLE_AFTER_FRAMES = 3;

/** A deterministic zig-zag "rift" path through the centre of the scene. */
function riftPoints(): [number, number, number][] {
  return [
    [0, 1.6, 0],
    [0.08, 1.05, 0],
    [-0.06, 0.5, 0],
    [0, 0, 0],
    [0.06, -0.5, 0],
    [-0.08, -1.05, 0],
    [0, -1.6, 0],
  ];
}

function PixelProbe({ onReport }: { onReport: (report: WebGLProbeReport) => void }) {
  const gl = useThree((state) => state.gl);
  const frames = useRef(0);
  const reported = useRef(false);

  useFrame(() => {
    frames.current += 1;
    if (reported.current || frames.current < SAMPLE_AFTER_FRAMES) return;
    reported.current = true;
    // preserveDrawingBuffer keeps the previous frame readable here.
    const context = gl.getContext();
    const pixel = new Uint8Array(4);
    const x = Math.floor(context.drawingBufferWidth / 2);
    const y = Math.floor(context.drawingBufferHeight / 2);
    context.readPixels(x, y, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel);
    const debugInfo = context.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      debugInfo ? context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : context.getParameter(context.RENDERER),
    );
    onReport({
      status: 'rendered',
      version: gl.capabilities.isWebGL2 ? 'webgl2' : 'webgl',
      renderer,
      centerPixel: [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0, pixel[3] ?? 0],
    });
  });

  return null;
}

/**
 * WebGL smoke test for the Infinite Rift stack (three + @react-three/fiber + @react-three/drei).
 * Renders a thin glowing line, reads the centre pixel back from the GPU and reports it.
 * NOT the final Rift component — it only proves that the 3D toolchain renders in a real browser.
 */
export function RiftWebGLProbe({ onReport }: { onReport?: (report: WebGLProbeReport) => void }) {
  const support = useMemo(() => detectWebGL(), []);
  const [report, setReport] = useState<WebGLProbeReport | null>(
    support.supported ? null : { status: 'unsupported', reason: support.reason },
  );
  const points = useMemo(() => riftPoints(), []);

  const handleReport = (next: WebGLProbeReport) => {
    setReport(next);
    onReport?.(next);
  };

  const status = report?.status ?? 'pending';

  return (
    <figure className="m-0 flex flex-col items-center gap-3" data-webgl-status={status}>
      <div className="h-64 w-40 overflow-hidden rounded-lg border bg-background" aria-hidden="true">
        {support.supported && (
          <Canvas
            orthographic
            camera={{ position: [0, 0, 5], zoom: 70 }}
            dpr={1}
            gl={{ preserveDrawingBuffer: true, antialias: true }}
            onCreated={({ gl }) => gl.setClearColor('#000000', 1)}
          >
            <mesh>
              <planeGeometry args={[0.5, 3.4]} />
              <meshBasicMaterial color={RIFT_GLOW} transparent opacity={0.35} />
            </mesh>
            <Line points={points} color={RIFT_CORE} lineWidth={3} />
            <PixelProbe onReport={handleReport} />
          </Canvas>
        )}
      </div>
      <figcaption className="text-center text-xs text-muted-foreground">
        <output data-testid="webgl-report">
          {status === 'pending' && 'WebGL: рендеринг…'}
          {report?.status === 'rendered' &&
            `${report.version.toUpperCase()} · ${report.renderer} · центр rgba(${report.centerPixel.join(', ')})`}
          {report?.status === 'unsupported' && `WebGL недоступний: ${report.reason}`}
        </output>
      </figcaption>
    </figure>
  );
}
