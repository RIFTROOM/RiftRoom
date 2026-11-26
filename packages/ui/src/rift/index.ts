// "@riftroom/ui/rift-3d" — the only entry that may pull in three / @react-three/*.
// Apps should use <Rift variant="hero"> from "@riftroom/ui" (it lazy-loads the scene); this entry
// exposes the scene and the WebGL smoke test for Storybook experiments and browser tests.
export { default as RiftHeroScene, type RiftFrameSample, type RiftHeroSceneProps } from './RiftHeroScene';
export type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';
export { RiftWebGLProbe, type WebGLProbeReport } from './RiftWebGLProbe';
export { detectWebGL, type WebGLSupport } from './webgl';
