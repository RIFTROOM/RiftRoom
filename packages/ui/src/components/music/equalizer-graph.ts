/*
 * The drawing behind the equalizer: a grid, the live spectrum and the curve through the bands. Plain canvas — it is redrawn
 * with every frame of the sound, which is no work for React.
 */

/** Room around the plot for the texts: decibels on the left, frequencies below. In CSS pixels. */
export const PLOT = { left: 47, right: 24, top: 26, bottom: 34 } as const;
export const LIMIT_DB = 12;

/** The share of the plot's height from its top, 0…1. */
export const levelToShare = (db: number): number => (LIMIT_DB - db) / (2 * LIMIT_DB);

/** What a pointer at this height (from the top of the graph) means, in dB; may lie outside the limits. */
export const heightToLevel = (y: number, graphHeight: number): number => LIMIT_DB - (2 * LIMIT_DB * (y - PLOT.top)) / Math.max(1, graphHeight - PLOT.top - PLOT.bottom);

const BAR_STEP = 4;
/** Bars the spectrum can have on the widest page. */
export const MAX_BARS = 400;

export interface EqualizerFrame {
  readonly bands: readonly number[];
  readonly enabled: boolean;
  /** 0…1 from the lowest frequency to the highest; null — nothing sounds. */
  readonly levels: Float32Array | null;
}

export function drawEqualizer(canvas: HTMLCanvasElement, { bands, enabled, levels }: EqualizerFrame): void {
  const context = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!context || width === 0 || height === 0) return;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const [pixelWidth, pixelHeight] = [Math.round(width * density), Math.round(height * density)];
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);

  const plotWidth = width - PLOT.left - PLOT.right;
  const plotHeight = height - PLOT.top - PLOT.bottom;
  const bottom = PLOT.top + plotHeight;
  const x = (index: number) => PLOT.left + (plotWidth * index) / (bands.length - 1);
  const y = (db: number) => PLOT.top + plotHeight * levelToShare(db);

  context.fillStyle = '#ffffff17';
  for (let db = -LIMIT_DB; db <= LIMIT_DB; db += 6) context.fillRect(32, y(db), width - 38, 1);

  if (levels) {
    const bars = Math.min(levels.length, Math.floor(plotWidth / BAR_STEP));
    context.fillStyle = '#85c9ff35';
    for (let bar = 0; bar < bars; bar += 1) {
      const level = levels[Math.floor((bar * levels.length) / bars)]!;
      context.fillRect(PLOT.left + bar * BAR_STEP, bottom, 2, -(level ** 2) * plotHeight);
    }
  }

  context.fillStyle = '#ffffff0d';
  for (const index of bands.keys()) context.fillRect(x(index), PLOT.top, 1, plotHeight);

  context.beginPath();
  for (const [index, db] of bands.entries()) {
    if (index === 0) {
      context.moveTo(x(0), y(db));
      continue;
    }
    const middle = (x(index - 1) + x(index)) / 2;
    context.bezierCurveTo(middle, y(bands[index - 1]!), middle, y(db), x(index), y(db));
  }
  const curve = context.createLinearGradient(40, 0, width, 0);
  curve.addColorStop(0, '#84e1ff');
  curve.addColorStop(0.54, '#c4c3ff');
  curve.addColorStop(1, '#efbfe9');
  context.lineWidth = 2.5;
  context.strokeStyle = enabled ? curve : '#8a8a8a';
  context.stroke();

  context.lineTo(x(bands.length - 1), bottom);
  context.lineTo(x(0), bottom);
  const fog = context.createLinearGradient(0, 0, 0, height);
  fog.addColorStop(0, '#b8cfff38');
  fog.addColorStop(1, '#b8cfff00');
  context.fillStyle = fog;
  context.fill();
}
