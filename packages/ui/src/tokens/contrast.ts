// OKLCH -> relative luminance and WCAG 2.x contrast ratio. Test-only helper for token checks.
export interface Oklch {
  l: number;
  c: number;
  h: number;
}

export function parseOklch(value: string): Oklch {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(value.trim());
  if (!match) throw new Error(`Not an oklch() colour: ${value}`);
  return { l: Number(match[1]), c: Number(match[2]), h: Number(match[3]) };
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Linear-light sRGB channels (clamped to the sRGB gamut). */
export function oklchToLinearSrgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const lp = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const mp = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const sp = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp01(4.0767416621 * lp - 3.3077115913 * mp + 0.2309699292 * sp),
    clamp01(-1.2684380046 * lp + 2.6097574011 * mp - 0.3413193965 * sp),
    clamp01(-0.0041960863 * lp - 0.7034186147 * mp + 1.707614701 * sp),
  ];
}

/** Gamma-encoded sRGB, 0…1, with an alpha: what the browser blends. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const encode = (channel: number) => (channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055);
const decode = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

/** `oklch(l c h)`, `rgb(r g b / a)`. */
export function parseColor(value: string): Rgba {
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)$/.exec(value.trim());
  if (rgb) return { r: Number(rgb[1]) / 255, g: Number(rgb[2]) / 255, b: Number(rgb[3]) / 255, a: Number(rgb[4]) };
  const [r, g, b] = oklchToLinearSrgb(parseOklch(value)).map(encode) as [number, number, number];
  return { r, g, b, a: 1 };
}

/** One colour laid on another, opaque one. */
export function blend(top: Rgba, under: Rgba): Rgba {
  const mix = (a: number, b: number) => a * top.a + b * (1 - top.a);
  return { r: mix(top.r, under.r), g: mix(top.g, under.g), b: mix(top.b, under.b), a: 1 };
}

/** WCAG contrast of a colour on what lies under it, from the bottom (opaque) up. */
export function contrastOn(text: Rgba, layers: readonly Rgba[]): number {
  const ground = layers.reduce((under, layer) => blend(layer, under));
  const luminance = ({ r, g, b }: Rgba) => 0.2126 * decode(r) + 0.7152 * decode(g) + 0.0722 * decode(b);
  const [hi, lo] = [luminance(blend(text, ground)), luminance(ground)].toSorted((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export function relativeLuminance(colour: Oklch): number {
  const [r, g, b] = oklchToLinearSrgb(colour);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: Oklch, b: Oklch): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].toSorted((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
