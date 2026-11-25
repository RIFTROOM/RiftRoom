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
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  DoubleSide,
  PlaneGeometry,
  ShaderMaterial,
  type Camera,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';
import { CAMERA, RIFT_LAYERS, layerFrame, layerZ, perspectiveScale, riftLayers } from '../brand/rift/shape';
import { oklchToLinearSrgb, parseOklch } from '../tokens/contrast';
import { fogFragment, fogVertex, sheetFragment, sheetVertex } from './shaders';
import { bakeNoise } from './noise';
import { buildSheets } from './sheets';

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

const QUALITY: Record<RiftQualityLevel, { segments: number; radial: number; dpr: [number, number]; fps: number }> = {
  high: { segments: 260, radial: 12, dpr: [1, 1.75], fps: 30 },
  balanced: { segments: 190, radial: 10, dpr: [1, 1.25], fps: 30 },
  low: { segments: 130, radial: 8, dpr: [0.75, 1], fps: 24 },
};

/** Moment shown when the Rift is static (reduced motion): chosen for a balanced light distribution. */
const STATIC_TIME = 37;
const LOOK_AT_Z = -4;
/** Below this aspect the camera widens its view so the tear still reads as a whole on tall Stages. */
const NARROW_ASPECT = 1.3;
const MAX_FOV = 54;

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

function sheetGeometry(segments: number, radial: number) {
  const data = buildSheets(riftLayers(RIFT_LAYERS, { segments, detail: 1 }), { radial });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('aEdge', new BufferAttribute(data.edge, 1));
  geometry.setAttribute('aDepth', new BufferAttribute(data.depth, 1));
  geometry.setAttribute('aU', new BufferAttribute(data.u, 1));
  geometry.setAttribute('aCentre', new BufferAttribute(data.centre, 2));
  geometry.setAttribute('aLight', new BufferAttribute(data.light, 1));
  geometry.setIndex(new BufferAttribute(data.index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/** Vertical field of view for a frame aspect: narrow (portrait) Stages see a wider slice of the scene. */
function fovFor(aspect: number) {
  if (aspect >= NARROW_ASPECT) return CAMERA.fov;
  const half = Math.atan((Math.tan((CAMERA.fov * Math.PI) / 360) * NARROW_ASPECT) / aspect);
  return Math.min(MAX_FOV, (half * 360) / Math.PI);
}

function RiftWorld({ quality, animated, active, onReady, onSample }: Omit<RiftHeroSceneProps, 'onContextLost'>) {
  const { invalidate, gl, scene, camera, clock, size } = useThree();
  const settings = QUALITY[quality];
  const mountedAt = useRef(0);
  const frames = useRef(0);
  const sampled = useRef(false);

  const assets = useMemo(() => {
    const core = tokenColour('--rift-core', [0.92, 0.98, 1]);
    const glow = tokenColour('--rift-glow', [0.25, 0.75, 0.85]);
    const bloom = tokenColour('--rift-bloom', [0.1, 0.45, 0.6]);
    const time = { value: STATIC_TIME };
    const baked = bakeNoise();
    const noise = new DataTexture(baked.data, baked.size, baked.size, RedFormat);
    noise.wrapS = RepeatWrapping;
    noise.wrapT = RepeatWrapping;
    noise.magFilter = LinearFilter;
    noise.minFilter = LinearMipmapLinearFilter;
    noise.generateMipmaps = true;
    noise.needsUpdate = true;
    const noiseUniforms = { uNoise: { value: noise }, uNoiseScale: { value: 1 / baked.period } };

    const sheetMaterial = new ShaderMaterial({
      vertexShader: sheetVertex,
      fragmentShader: sheetFragment,
      side: DoubleSide,
      uniforms: {
        ...noiseUniforms,
        uTime: time,
        uDrift: { value: 1 },
        uBreath: { value: 1 },
        uCore: { value: core },
        uGlow: { value: glow },
        uBloom: { value: bloom },
      },
    });
    const fogMaterial = (strength: number) =>
      new ShaderMaterial({
        vertexShader: fogVertex,
        fragmentShader: fogFragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { ...noiseUniforms, uTime: time, uColour: { value: glow }, uStrength: { value: strength } },
      });
    // Veils hang between the deeper sheets, around the axis of the abyss.
    const veil = (depth: number, strength: number) => {
      const { centre, radius } = layerFrame(depth);
      const z = layerZ(depth);
      const scale = perspectiveScale(z);
      return {
        geometry: new PlaneGeometry((radius.x * 2.2) / scale, (radius.y * 2.2) / scale),
        material: fogMaterial(strength),
        position: [centre.x / scale, centre.y / scale, z] as [number, number, number],
      };
    };

    return {
      time,
      noise,
      sheets: { geometry: sheetGeometry(settings.segments, settings.radial), material: sheetMaterial },
      fog: [veil(0.42, 0.018), veil(0.78, 0.012)],
    };
  }, [settings.segments, settings.radial]);

  useEffect(() => {
    mountedAt.current = performance.now();
  }, []);

  // Free GPU resources on unmount / quality change (R3F disposes the renderer itself).
  useEffect(
    () => () => {
      for (const part of [assets.sheets, ...assets.fog]) {
        part.geometry.dispose();
        part.material.dispose();
      }
      assets.noise.dispose();
    },
    [assets],
  );

  // Resize: keep the whole tear readable on narrow Stages.
  useEffect(() => {
    const perspective = camera as PerspectiveCamera;
    const fov = fovFor(size.width / Math.max(1, size.height));
    if (Math.abs(perspective.fov - fov) > 0.01) {
      perspective.fov = fov;
      perspective.updateProjectionMatrix();
    }
    invalidate();
  }, [camera, size.width, size.height, invalidate]);

  // Frame driver: throttled to `fps` while animated and visible; otherwise frames on demand only.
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
    const uniforms = assets.sheets.material.uniforms;
    uniforms.uDrift!.value = animated ? 1 : 0;
    // Very restrained breathing of the light (±4 %).
    uniforms.uBreath!.value = 1 + (animated ? 0.04 * Math.sin(t * 0.33) : 0);
    // Very slow parallax: the sheets at different depths slide against each other.
    camera.position.x = animated ? 0.09 * Math.sin(t * 0.055) : 0;
    camera.position.y = animated ? 0.05 * Math.sin(t * 0.043 + 1.3) : 0;
    camera.lookAt(0, 0, LOOK_AT_Z);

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
      <mesh geometry={assets.sheets.geometry} material={assets.sheets.material} />
      {assets.fog.map((veil) => (
        <mesh key={veil.position[2]} geometry={veil.geometry} material={veil.material} position={veil.position} renderOrder={1} />
      ))}
    </>
  );
}

/**
 * The Infinite Rift hero (Torn Reality): a perspective view through a stack of torn sheets of black
 * reality into the abyss — one draw call for every sheet, plus two fog veils. Rendered on demand
 * (≤ 30 fps while animated, two frames when static), paused while
 * inactive. Lazy-loaded by <Rift variant="hero"> — never import it from the main entry.
 */
export default function RiftHeroScene({ quality, animated, active, onReady, onContextLost, onSample }: RiftHeroSceneProps) {
  const settings = QUALITY[quality];
  // [min, max] is clamped to the device pixel ratio by R3F: a 1× screen never renders at 1.75×.
  const [dpr, setDpr] = useState<number | [number, number]>(settings.dpr);
  return (
    <div className="absolute inset-0">
    <Canvas
      flat
      dpr={dpr}
      frameloop="demand"
      gl={{ antialias: quality !== 'low', alpha: false, stencil: false, powerPreference: 'high-performance' }}
      camera={{ fov: CAMERA.fov, near: 0.1, far: 60, position: [0, 0, CAMERA.distance] }}
      onCreated={({ gl, camera }) => {
        gl.setClearColor('#000000', 1);
        camera.lookAt(0, 0, LOOK_AT_Z);
        gl.domElement.addEventListener('webglcontextlost', (event: Event) => {
          event.preventDefault();
          onContextLost?.();
        });
      }}
    >
      {/* Adaptive quality: drop the pixel ratio if the device cannot keep up. */}
      <PerformanceMonitor onDecline={() => setDpr([Math.min(settings.dpr[0], window.devicePixelRatio || 1), settings.dpr[0]])} />
      <RiftWorld quality={quality} animated={animated} active={active} onReady={onReady} onSample={onSample} />
    </Canvas>
    </div>
  );
}
