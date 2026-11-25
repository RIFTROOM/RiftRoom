// "@riftroom/ui/rift-3d" — the only entry that may pull in three / @react-three/*.
// Load it lazily (React.lazy / dynamic import) so Three.js never lands in the main bundle.
export { RiftWebGLProbe, type WebGLProbeReport } from './RiftWebGLProbe';
export { detectWebGL, type WebGLSupport } from './webgl';
