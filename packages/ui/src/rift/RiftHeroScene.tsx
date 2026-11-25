// React Three Fiber drives Three.js imperatively: the frame loop mutates scene objects, uniforms and
// the camera outside React by design, which the React-Compiler immutability rule cannot model.
/* oxlint-disable react/immutability */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeElements } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  PlaneGeometry,
  ShaderMaterial,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';
import { CAMERA, HALF_HEIGHT, fbm1, outlineNormals, riftOutline, riftRings, type RiftRing } from '../brand/rift/shape';
import { oklchToLinearSrgb, parseOklch } from '../tokens/contrast';
import { fogFragment, fogVertex, lipFragment, lipVertex, wallFragment, wallVertex } from './shaders';

// Same augmentation as in RiftWebGLProbe.tsx: under npm `install-strategy=linked` the fiber package
// cannot reach @types/react, so <mesh> etc. are declared where 'react' resolves to this workspace.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

export type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';

export interface RiftFrameSample {
  width: number;
  height: number;
  /** RGBA, bottom-up rows (WebGL readPixels order). */
  pixels: Uint8Array;
}

export interface RiftHeroSceneProps {
  quality: RiftQualityLevel;
  /** false = one static frame (reduced motion / explicit opt-out). */
  animated: boolean;
  /** false when the Rift is off-screen or the tab is hidden: no frames are rendered. */
  active: boolean;
  onReady?: (info: RiftRenderInfo) => void;
  onContextLost?: () => void;
  /** Test hook: one frame read back right after rendering (no preserveDrawingBuffer needed). */
  onSample?: (frame: RiftFrameSample) => void;
}

const QUALITY: Record<RiftQualityLevel, { segments: number; rings: number; dpr: [number, number]; fps: number }> = {
  high: { segments: 120, rings: 30, dpr: [1, 1.75], fps: 30 },
  balanced: { segments: 84, rings: 22, dpr: [1, 1.25], fps: 30 },
  low: { segments: 56, rings: 16, dpr: [0.75, 1], fps: 24 },
};

/** Moment shown when the Rift is static (reduced motion): chosen for a balanced light distribution. */
const STATIC_TIME = 37;
const LOOK_AT = { x: 0.05, y: 0, z: -3.2 };

/** Token colours (CSS oklch) → linear RGB for the shaders, so the Rift follows the design system. */
function tokenColour(name: string, fallback: [number, number, number]) {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const [r, g, b] = oklchToLinearSrgb(parseOklch(value));
    return new Color(r, g, b);
  } catch {
    return new Color(...fallback);
  }
}

function buildWalls(rings: RiftRing[]) {
  const perRing = rings[0]?.points.length ?? 0;
  const positions = new Float32Array(rings.length * perRing * 3);
  const depth = new Float32Array(rings.length * perRing);
  const u = new Float32Array(rings.length * perRing);
  rings.forEach((ring, k) => {
    ring.points.forEach((p, j) => {
      const i = k * perRing + j;
      positions.set([p.x, p.y, ring.z], i * 3);
      depth[i] = ring.depth;
      u[i] = j / perRing;
    });
  });
  const index: number[] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    for (let j = 0; j < perRing; j++) {
      const a = k * perRing + j;
      const b = k * perRing + ((j + 1) % perRing);
      const c = (k + 1) * perRing + j;
      const d = (k + 1) * perRing + ((j + 1) % perRing);
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aDepth', new BufferAttribute(depth, 1));
  geometry.setAttribute('aU', new BufferAttribute(u, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Ribbon outward from the opening; its width breathes along the outline so the light is uneven. */
function buildLip(ring: RiftRing, width: number, variation: number, seed: number) {
  const points = ring.points;
  const normals = outlineNormals(points, 4);
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const across = new Float32Array(n * 2);
  const u = new Float32Array(n * 2);
  points.forEach((p, i) => {
    const nrm = normals[i] as { x: number; y: number };
    const t = i / n;
    // Taper at the tips (|y| near the ends) so the light does not spike past the silhouette.
    const tip = Math.min(1, (HALF_HEIGHT - Math.abs(p.y)) / 0.35);
    const w = width * Math.max(0.15, tip) * (1 + variation * fbm1(t * 9, seed));
    positions.set([p.x, p.y, 0.02], i * 6);
    positions.set([p.x + nrm.x * w, p.y + nrm.y * w, 0.02], i * 6 + 3);
    across.set([0, 1], i * 2);
    u.set([t, t], i * 2);
  });
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    const b = ((i + 1) % n) * 2;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aAcross', new BufferAttribute(across, 1));
  geometry.setAttribute('aU', new BufferAttribute(u, 1));
  geometry.setIndex(index);
  return geometry;
}

function RiftWorld({ quality, animated, active, onReady, onSample }: Omit<RiftHeroSceneProps, 'onContextLost'>) {
  const { invalidate, gl, scene, camera, clock } = useThree();
  const settings = QUALITY[quality];
  const mountedAt = useRef(0);
  const frames = useRef(0);
  const sampled = useRef(false);

  const assets = useMemo(() => {
    const rings = riftRings(settings.rings, { segments: settings.segments, detail: 1 });
    // The light around the opening follows a smoothed outline: normals of the torn edge would
    // cross at every jag and throw spiky triangles across the black.
    const opening: RiftRing = { depth: 0, z: 0, points: riftOutline({ segments: settings.segments, detail: 0 }) };
    const core = tokenColour('--rift-core', [0.92, 0.98, 1]);
    const glow = tokenColour('--rift-glow', [0.25, 0.75, 0.85]);
    const bloom = tokenColour('--rift-bloom', [0.1, 0.45, 0.6]);
    const time = { value: STATIC_TIME };

    const wallMaterial = new ShaderMaterial({
      vertexShader: wallVertex,
      fragmentShader: wallFragment,
      side: DoubleSide,
      uniforms: { uTime: time, uCore: { value: core }, uGlow: { value: glow }, uBloom: { value: bloom } },
    });
    const lipMaterial = (colour: Color, strength: number, falloff: number, wisp: number) =>
      new ShaderMaterial({
        vertexShader: lipVertex,
        fragmentShader: lipFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: {
          uTime: time,
          uColour: { value: colour },
          uStrength: { value: strength },
          uFalloff: { value: falloff },
          uWisp: { value: wisp },
        },
      });
    const fogMaterial = (strength: number) =>
      new ShaderMaterial({
        vertexShader: fogVertex,
        fragmentShader: fogFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: time, uColour: { value: glow }, uStrength: { value: strength } },
      });

    return {
      time,
      walls: { geometry: buildWalls(rings), material: wallMaterial },
      // The bright lip follows the torn ring itself (smoothed normals keep it from spiking).
      edge: { geometry: buildLip(rings[0] as RiftRing, 0.045, 0.6, 3), material: lipMaterial(core, 0.6, 2.2, 0.85) },
      halo: { geometry: buildLip(opening, 0.5, 0.65, 8), material: lipMaterial(glow, 0.2, 2.8, 1) },
      fog: [
        { geometry: new PlaneGeometry(1.1, 2.4), material: fogMaterial(0.1), z: -2.4, x: 0.05 },
        { geometry: new PlaneGeometry(0.9, 1.9), material: fogMaterial(0.07), z: -5.6, x: 0.18 },
      ],
    };
  }, [settings.rings, settings.segments]);

  useEffect(() => {
    mountedAt.current = performance.now();
  }, []);

  // Free GPU resources on unmount / quality change (R3F disposes the renderer itself).
  useEffect(
    () => () => {
      for (const part of [assets.walls, assets.edge, assets.halo, ...assets.fog]) {
        part.geometry.dispose();
        part.material.dispose();
      }
    },
    [assets],
  );

  // Frame driver: throttled to `fps` while animated and visible; otherwise a single frame on demand.
  useEffect(() => {
    if (!active) return;
    if (!animated) {
      invalidate();
      return;
    }
    let raf = 0;
    let last = 0;
    const interval = 1000 / settings.fps;
    const tick = (now: number) => {
      if (now - last >= interval) {
        last = now;
        invalidate();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, animated, invalidate, settings.fps]);

  // Test hook: read the frame right after it is drawn.
  useEffect(() => {
    if (!onSample) return;
    const previous = scene.onAfterRender;
    scene.onAfterRender = (renderer: WebGLRenderer, _scene: Scene, _camera: Camera) => {
      if (sampled.current || frames.current < 2) return;
      sampled.current = true;
      const context = renderer.getContext();
      const width = context.drawingBufferWidth;
      const height = context.drawingBufferHeight;
      const pixels = new Uint8Array(width * height * 4);
      context.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, pixels);
      onSample({ width, height, pixels });
    };
    invalidate();
    return () => {
      scene.onAfterRender = previous;
    };
  }, [onSample, scene, invalidate]);

  useFrame(() => {
    const t = animated ? clock.elapsedTime : STATIC_TIME;
    assets.time.value = t;
    // Very slow parallax and breathing — the abyss is alive, never busy.
    camera.position.x = CAMERA.offsetX + (animated ? 0.07 * Math.sin(t * 0.06) : 0);
    camera.position.y = CAMERA.offsetY + (animated ? 0.035 * Math.sin(t * 0.045 + 1.3) : 0);
    camera.lookAt(LOOK_AT.x, LOOK_AT.y, LOOK_AT.z);
    assets.halo.material.uniforms.uStrength!.value = 0.2 * (1 + (animated ? 0.05 * Math.sin(t * 0.35) : 0));

    frames.current += 1;
    // Static mode draws two frames: the first compiles shaders and warms up, the second is measured.
    if (frames.current < 2) invalidate();
    if (frames.current === 2 && onReady) {
      onReady({
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        initMs: Math.round(performance.now() - mountedAt.current),
        webgl2: gl.capabilities.isWebGL2,
        dpr: gl.getPixelRatio(),
      });
    }
    if (frames.current === 2 && onSample) invalidate();
  });

  return (
    <>
      <mesh geometry={assets.walls.geometry} material={assets.walls.material} />
      <mesh geometry={assets.halo.geometry} material={assets.halo.material} renderOrder={1} />
      <mesh geometry={assets.edge.geometry} material={assets.edge.material} renderOrder={2} />
      {assets.fog.map((veil) => (
        <mesh key={veil.z} geometry={veil.geometry} material={veil.material} position={[veil.x, 0, veil.z]} renderOrder={3} />
      ))}
    </>
  );
}

/**
 * The Infinite Rift hero: a perspective view into a tunnel of irregular rings that converge into
 * darkness. Rendered on demand (≤ 30 fps while animated, one frame when static), paused while
 * inactive. Lazy-loaded by <Rift variant="hero"> — never import it from the main entry.
 */
export default function RiftHeroScene({ quality, animated, active, onReady, onContextLost, onSample }: RiftHeroSceneProps) {
  const settings = QUALITY[quality];
  const [dpr, setDpr] = useState<number>(settings.dpr[1]);
  return (
    <div className="absolute inset-0">
    <Canvas
      flat
      dpr={dpr}
      frameloop="demand"
      gl={{ antialias: quality !== 'low', alpha: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: CAMERA.fov, near: 0.1, far: 60, position: [CAMERA.offsetX, CAMERA.offsetY, CAMERA.distance] }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor('#000000', 1);
        camera.lookAt(LOOK_AT.x, LOOK_AT.y, LOOK_AT.z);
        gl.domElement.addEventListener('webglcontextlost', (event: Event) => {
          event.preventDefault();
          onContextLost?.();
        });
      }}
    >
      {/* Adaptive quality: drop the pixel ratio if the device cannot keep up. */}
      <PerformanceMonitor onDecline={() => setDpr(settings.dpr[0])} />
      <RiftWorld quality={quality} animated={animated} active={active} onReady={onReady} onSample={onSample} />
    </Canvas>
    </div>
  );
}
