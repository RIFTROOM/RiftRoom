// GLSL for the Infinite Rift. Static strings compiled by WebGL — no eval, nothing fetched at runtime.

const NOISE = /* glsl */ `
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return s;
  }
`;

/** Inner walls of the abyss: lit near the torn edge, fading through dark cyan into black depth. */
export const wallVertex = /* glsl */ `
  attribute float aDepth;
  attribute float aU;
  varying float vDepth;
  varying float vU;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  void main() {
    vDepth = aDepth;
    vU = aU;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

export const wallFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uCore;
  uniform vec3 uGlow;
  uniform vec3 uBloom;
  varying float vDepth;
  varying float vU;
  varying vec3 vNormalV;
  varying vec3 vViewPos;
  ${NOISE}
  void main() {
    float d = vDepth;
    // Striations flowing slowly inward along the walls.
    float flow = fbm(vec2(vU * 34.0, d * 7.0 - uTime * 0.05));
    float fine = fbm(vec2(vU * 120.0, d * 24.0 + uTime * 0.02));
    // Light emitted from just inside the edge, decaying with depth.
    float lip = exp(-d * 22.0);
    float inner = exp(-d * 7.0) * 0.22;
    float light = (lip * 0.9 + inner) * (0.15 + 1.25 * flow * flow + 0.3 * fine);
    // Grazing angles catch more light: the walls read as surfaces, not a flat fill.
    float facing = abs(dot(normalize(vNormalV), normalize(-vViewPos)));
    light *= mix(1.25, 0.35, facing);
    vec3 colour = mix(uCore, uGlow, smoothstep(0.0, 0.06, d));
    colour = mix(colour, uBloom * 0.3, smoothstep(0.06, 0.35, d));
    // Atmospheric falloff to almost absolute darkness at the throat.
    float fog = 1.0 - smoothstep(0.06, 0.55, d);
    gl_FragColor = vec4(colour * light * fog, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Ribbons around the opening: a thin bright lip and a wide smoky halo spilling onto the black. */
export const lipVertex = /* glsl */ `
  attribute float aAcross;
  attribute float aU;
  varying float vAcross;
  varying float vU;
  void main() {
    vAcross = aAcross;
    vU = aU;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const lipFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColour;
  uniform float uStrength;
  uniform float uFalloff;
  uniform float uWisp;
  varying float vAcross;
  varying float vU;
  ${NOISE}
  void main() {
    float wisp = fbm(vec2(vU * 46.0, vAcross * 3.0 - uTime * 0.04));
    float smoke = fbm(vec2(vU * 11.0 + uTime * 0.01, vAcross * 1.4));
    float edge = pow(1.0 - vAcross, uFalloff);
    float a = edge * mix(1.0, (0.2 + 1.3 * wisp * smoke), uWisp) * uStrength;
    gl_FragColor = vec4(uColour * a, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Thin veils of fog hanging inside the abyss (elliptical mask, no visible rectangle). */
export const fogVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const fogFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColour;
  uniform float uStrength;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float mask = 1.0 - smoothstep(0.35, 1.0, length(p * vec2(1.35, 0.9)));
    float n = fbm(vec2(vUv.x * 3.0 + uTime * 0.012, vUv.y * 5.0 - uTime * 0.02));
    float veil = smoothstep(0.45, 0.85, n) * mask * uStrength;
    gl_FragColor = vec4(uColour * veil, 1.0);
    #include <colorspace_fragment>
  }
`;
