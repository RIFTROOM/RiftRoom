// GLSL for the Infinite Rift (Torn Reality). Static strings compiled by WebGL — no eval, nothing
// fetched at runtime.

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
    for (int i = 0; i < 4; i++) {
      s += a * vnoise(p);
      p = p * 2.03 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return s / 0.9375;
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
  uniform float uTime;
  uniform float uDrift;
  varying float vEdge;
  varying float vDepth;
  varying float vU;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vToAbyss;
  void main() {
    vec3 p = position;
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
  varying float vEdge;
  varying float vDepth;
  varying float vU;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vToAbyss;
  ${NOISE}
  void main() {
    float e = vEdge;
    // Rock relief: strata parallel to the torn edge (lines of equal distance), broken by chips.
    // Coordinates around the hole are periodic (cos / sin of the angle): no seam where u wraps.
    vec2 around = vec2(cos(vU * 6.2831853), sin(vU * 6.2831853));
    float strata = fbm(around * 10.0 + vec2(e * 15.0 + vDepth * 13.0, -e * 11.0 - uTime * 0.008));
    float chips = fbm(vWorld.xy * 4.5 + vDepth * 7.0);
    float h = strata * 0.35 + chips * 0.7;
    // Bump the surface normal by the relief (derivatives in uniform control flow).
    vec3 n = normalize(vNormalW);
    vec3 dpx = dFdx(vWorld);
    vec3 dpy = dFdy(vWorld);
    vec2 dh = vec2(dFdx(h), dFdy(h)) * 0.9;
    vec3 r1 = cross(dpy, n);
    vec3 r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
    n = normalize(abs(det) * n - grad);

    float facing = max(dot(n, normalize(vToAbyss)), 0.0);
    // The lit lip of the tear and the cold light spilling from it over the surface.
    float lip = exp(-e * 40.0) * 1.7;
    // Front plates catch light across a broader band than the distant ones.
    float spill = exp(-e * mix(5.5, 11.0, vDepth));
    // Torn edges are lit unevenly: long bright stretches, dark breaks.
    float uneven = fbm(around * 1.0 + vec2(vDepth * 4.3, vDepth * 6.1 + uTime * 0.01));
    uneven = smoothstep(0.34, 0.8, uneven);
    uneven = uneven * uneven * 1.9 + 0.05;
    // The cold key light is stronger on the lower right and upper left of every tear.
    vec2 outward = -normalize(vToAbyss.xy + 1e-4);
    uneven += 0.45 * smoothstep(0.1, 0.95, dot(outward, vec2(0.74, -0.67))) + 0.2 * smoothstep(0.3, 1.0, dot(outward, vec2(-0.5, 0.86)));
    float light = (lip * (0.35 + 1.0 * facing) + spill * facing * facing * (0.1 + 0.5 * strata)) * uneven;
    // Beyond the lit band the surface is simply black.
    light *= 1.0 - smoothstep(0.3, 0.9, e);
    // Farther sheets are dimmer (atmospheric falloff into the abyss).
    light *= mix(1.0, 0.28, pow(vDepth, 0.85)) * uBreath;

    vec3 colour = mix(uBloom * 0.35, uGlow, smoothstep(0.03, 0.42, light));
    colour = mix(colour, uCore, smoothstep(0.65, 1.4, light));
    // Soft shoulder instead of clipping: the brightest stretches stay white-cyan, never burnt out.
    colour *= 1.25 * light / (1.0 + 0.85 * light);
    // A breath of haze on the farthest sheets, so the depth reads even where nothing is lit.
    colour += uBloom * 0.01 * vDepth * vDepth;
    gl_FragColor = vec4(colour, 1.0);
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
    float mask = 1.0 - smoothstep(0.3, 1.0, length(p));
    float n = fbm(vec2(vUv.x * 3.0 + uTime * 0.01, vUv.y * 4.0 - uTime * 0.016));
    float veil = smoothstep(0.45, 0.9, n) * mask * uStrength;
    gl_FragColor = vec4(uColour * veil, 1.0);
    #include <colorspace_fragment>
  }
`;
