/**
 * Brightness any part of a cover may have before the page darkens it, 0…1 (sRGB). Under the overlay grey text on it stays
 * above 4.5:1, also in a selected row (checked in music-page.test.tsx).
 */
export const COVER_BRIGHTNESS_LIMIT = 0.48;

/** The sample is SIDE × SIDE pixels, looked at in blocks: the blur leaves a ninth of a cover about as bright as it was. */
const SIDE = 12;
const BLOCK = 4;

/** How much of its brightness a cover keeps: 1 — all of it. `pixels` — RGBA of a SIDE × SIDE sample, as canvas gives them. */
export function coverDimming(pixels: ArrayLike<number>): number {
  const blocks = new Float64Array((SIDE / BLOCK) ** 2);
  for (let pixel = 0; pixel < SIDE * SIDE; pixel += 1) {
    const block = Math.floor(pixel / SIDE / BLOCK) * (SIDE / BLOCK) + Math.floor((pixel % SIDE) / BLOCK);
    blocks[block]! += (0.2126 * pixels[pixel * 4]! + 0.7152 * pixels[pixel * 4 + 1]! + 0.0722 * pixels[pixel * 4 + 2]!) / 255 / BLOCK ** 2;
  }
  const brightest = Math.max(...blocks);
  return brightest <= COVER_BRIGHTNESS_LIMIT ? 1 : Math.floor((COVER_BRIGHTNESS_LIMIT / brightest) * 100) / 100;
}

/** The same, measured on a loaded picture; one that must not be read (another origin) is treated as a white one. */
export function measureDimming(image: HTMLImageElement): number {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return COVER_BRIGHTNESS_LIMIT;
  try {
    context.drawImage(image, 0, 0, SIDE, SIDE);
    return coverDimming(context.getImageData(0, 0, SIDE, SIDE).data);
  } catch {
    return COVER_BRIGHTNESS_LIMIT;
  }
}
