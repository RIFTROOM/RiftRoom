// GLSL for the Infinite Rift (Torn Reality). Static strings compiled by WebGL — no eval, nothing
// fetched at runtime.

/**
 * Fractal noise is baked once into a small tileable texture (noise.ts): a filtered lookup instead of
 * evaluating fBm per pixel — the Rift covers the whole Stage, so this is its main per-pixel cost.
 * `uNoiseScale` = 1 / period converts noise units into texture tiles.
 */
const NOISE = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uNoiseScale;
  float fbm(vec2 p) {
    return texture2D(uNoise, p * uNoiseScale).r;
  }
`;

/**
 * Torn sheets of black reality. Attributes come from sheets.ts: distance from the torn edge
 * (in units of the hole size), depth of the sheet, position around the hole and the hole centre.
 */
export const sheetVertex = /* glsl */ `
  attribute float aEdge;
  attribute float aDepth;
  attribute float aU;
  attribute vec2 aCentre;
  attribute float aLight;
  uniform float uTime;
  uniform float uDrift;
  varying float vEdge;
  varying float vDepth;
  varying float vU;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vToAbyss;
  varying float vLight;
  void main() {
    vec3 p = position;
    vLight = aLight;
    // Inner sheets shift a hair against each other: the layers stay alive, never busy.
    float phase = aDepth * 5.0;
    p.xy += uDrift * aDepth * 0.035 * vec2(sin(uTime * 0.05 + phase), cos(uTime * 0.041 + phase * 1.3));
    vEdge = aEdge;
    vDepth = aDepth;
    vU = aU;
    vWorld = p;
    vNormalW = normal;
    // Light comes out of the abyss: from the hole centre, a little in front of the sheet.
    vec2 toCentre = aCentre - p.xy;
    vToAbyss = vec3(toCentre, length(toCentre) * 0.8 + 0.05);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

export const sheetFragment = /* glsl */ `
  uniform float uTime;
  uniform float uBreath;
  uniform vec3 uCore;
  uniform vec3 uGlow;
  uniform vec3 uBloom;
  uniform vec3 uHaze;
  varying float vEdge;
  varying float vDepth;
  varying float vU;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vToAbyss;
  varying float vLight;
  ${NOISE}
  void main() {
    float e = vEdge;
    float far = vDepth;
    // Depth blur: the farther the sheet, the coarser (softer) its texture and the wider its glow.
    float grain = mix(1.0, 0.42, far);
    // Smoke: domain-warped noise that drifts very slowly — soft, flowing surfaces, not rock.
    vec2 p = vWorld.xy * (1.7 * grain) + vec2(far * 7.3, -far * 3.1);
    float warp = fbm(p * 0.55 + vec2(uTime * 0.006, -uTime * 0.004));
    float smoke = fbm(p + 1.6 * vec2(warp, -warp) + vec2(-uTime * 0.005, uTime * 0.007));
    // Folds parallel to the torn edge (lines of equal distance), periodic around the hole: no seam.
    vec2 around = vec2(cos(vU * 6.2831853), sin(vU * 6.2831853));
    float folds = fbm(around * (5.0 * grain) + vec2(e * 8.0 * grain + far * 11.0, -e * 6.0 - uTime * 0.005));
    float h = smoke * 0.55 + folds * 0.45;
    // A gentle bump of the surface normal (derivatives in uniform control flow), weaker with depth.
    vec3 n = normalize(vNormalW);
    vec3 dpx = dFdx(vWorld);
    vec3 dpy = dFdy(vWorld);
    vec2 dh = vec2(dFdx(h), dFdy(h)) * mix(0.55, 0.18, far);
    vec3 r1 = cross(dpy, n);
    vec3 r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    n = normalize(abs(det) * n - grad);

    float facing = max(dot(n, normalize(vToAbyss)), 0.0);
    // Uneven light along the edges: long bright runs and dark breaks (contrast raised per vertex value).
    float uneven = pow(vLight, 1.5);
    // Edge light: a thin bright core on near sheets, a soft halo (wider on far ones) and the cold light
    // spilling over the surface that faces the abyss.
    // Slightly restrained (background soft focus): the brightest runs stay bright, never glaring.
    float core = exp(-e * 55.0) * (1.0 - 0.5 * far) * 0.86;
    float halo = exp(-e * mix(18.0, 9.0, far));
    float spill = exp(-e * mix(6.0, 8.0, far));
    float light = (core * 2.3 * (0.35 + 0.9 * facing) + halo * 0.5 * (0.25 + 0.75 * facing) + spill * facing * facing * (0.03 + 0.34 * smoke)) * uneven;
    light *= 1.0 - smoothstep(0.4, 1.1, e);
    // Farther sheets: less contrast, dimmer (atmospheric falloff into the abyss).
    light *= mix(1.0, 0.42, pow(far, 0.9)) * uBreath;

    vec3 colour = mix(uBloom * 0.3, uGlow, smoothstep(0.03, 0.5, light));
    colour = mix(colour, uCore, smoothstep(0.85, 1.8, light) * (1.0 - 0.7 * far));
    // Soft shoulder instead of clipping (an in-shader bloom): bright runs stay white-cyan, never burnt out.
    colour *= 1.15 * light / (1.0 + 0.95 * light);
    // Coloured bloom around the lit edges: saturated cyan, not grey.
    colour += uBloom * halo * uneven * 0.14 * (1.0 - 0.5 * far) * uBreath;
    // Atmosphere: cyan ambient haze in the smoke, thicker in the depth and near the light.
    colour += uHaze * (0.1 + 0.6 * smoke * smoke) * far * far * exp(-e * 2.5) * 0.5;
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * The bottom of the abyss behind the farthest sheet: a deep teal glow fading into black — the tunnel
 * goes on, it is not a flat black hole.
 */
export const abyssVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const abyssFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uHaze;
  uniform vec3 uBloom;
  varying vec2 vUv;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float d = length(p * vec2(0.8, 1.0));
    float mist = fbm(p * 1.6 + vec2(uTime * 0.004, -uTime * 0.003));
    float glow = exp(-d * 2.4);
    vec3 colour = uHaze * (0.25 + 0.75 * mist) * glow * 0.9 + uBloom * 0.025 * exp(-d * 5.0);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * Veils of mist hanging between the sheets (one merged mesh; each quad carries its own strength):
 * the delicate glow between the layers. Elliptical mask — no visible rectangle.
 */
export const fogVertex = /* glsl */ `
  attribute float aStrength;
  attribute float aSeed;
  varying vec2 vUv;
  varying float vStrength;
  varying float vSeed;
  void main() {
    vUv = uv;
    vStrength = aStrength;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const fogFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColour;
  varying vec2 vUv;
  varying float vStrength;
  varying float vSeed;
  ${NOISE}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float mask = 1.0 - smoothstep(0.25, 1.0, length(p));
    float n = fbm(vec2(vUv.x * 2.6 + vSeed + uTime * 0.008, vUv.y * 3.2 - vSeed * 0.7 - uTime * 0.012));
    float veil = smoothstep(0.42, 0.9, n) * mask * vStrength;
    gl_FragColor = vec4(uColour * veil, 1.0);
    #include <colorspace_fragment>
  }
`;
