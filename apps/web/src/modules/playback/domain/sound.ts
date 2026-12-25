/*
 * How the sound is shaped: a six-band equalizer and one effect at a time. Pure — the numbers of the audio graph are
 * counted here; who makes the graph (infrastructure/audio) only turns the knobs.
 */

/** Centre frequencies in Hz: the first band is a low shelf, the last one a high shelf, the rest are bells. */
export const EQUALIZER_BANDS_HZ = [60, 150, 400, 1_000, 2_400, 15_000] as const;
/** Each band goes this far both ways, in dB. */
export const BAND_LIMIT_DB = 12;
export const BAND_STEP_DB = 0.5;

export const PRESETS = {
  flat: [0, 0, 0, 0, 0, 0],
  'deep-bass': [6, 4, 1, 0, 0, 1],
  vocal: [-2, -1, 2, 4, 3, 0],
  electronic: [4, 3, -1, -2, 2, 4],
  acoustic: [2, 1, 0, 2, 1, 3],
} as const satisfies Readonly<Record<string, readonly number[]>>;
export type SoundPreset = keyof typeof PRESETS;
export const SOUND_PRESETS = Object.keys(PRESETS) as readonly SoundPreset[];

export const SOUND_EFFECTS = ['none', 'underwater', 'underwater-wave', 'lo-fi', 'telephone', 'echo', 'chorus', 'reverb'] as const;
export type SoundEffect = (typeof SOUND_EFFECTS)[number];

export interface SoundSettings {
  /** false — the sound is as recorded; the settings are kept. */
  readonly enabled: boolean;
  /** One value in dB per band. */
  readonly bands: readonly number[];
  readonly effect: SoundEffect;
  /** How strong the effect is, 0–100. */
  readonly amount: number;
}

export const DEFAULT_SOUND: SoundSettings = Object.freeze({ enabled: true, bands: PRESETS.flat, effect: 'none', amount: 65 });

/** The nearest value a band can have; null — not a number. */
export function bandValue(raw: number): number | null {
  if (!Number.isFinite(raw)) return null;
  const stepped = Math.round(raw / BAND_STEP_DB) * BAND_STEP_DB;
  // `+ 0`: never a "−0 dB".
  return Math.max(-BAND_LIMIT_DB, Math.min(BAND_LIMIT_DB, stepped)) + 0;
}

/** null — the listener's own setting. */
export function presetOf(bands: readonly number[]): SoundPreset | null {
  return SOUND_PRESETS.find((id) => PRESETS[id].every((value, index) => value === bands[index])) ?? null;
}

/** Nothing would change: the player can do without the audio graph. */
export const isNeutral = ({ enabled, bands, effect }: SoundSettings): boolean => !enabled || (effect === 'none' && bands.every((value) => value === 0));

/** What the loudest raised band is taken down by before it is raised, so that nothing clips: 0 or less, in dB. */
export const compensationDb = ({ enabled, bands }: Pick<SoundSettings, 'enabled' | 'bands'>): number => (enabled ? 0 - Math.max(0, ...bands) : 0);

/** The knobs of the graph: track → pre → bands → high-pass → low-pass → direct / delay / space → limiter. */
export interface SoundGraphSettings {
  readonly preGain: number;
  readonly bandGainsDb: readonly number[];
  readonly highPassHz: number;
  readonly lowPassHz: number;
  /** The unprocessed part of the sound. */
  readonly directGain: number;
  readonly delaySeconds: number;
  readonly feedbackGain: number;
  /** The delayed part (echo, chorus). */
  readonly wetGain: number;
  /** The part that goes through the reverb. */
  readonly spaceGain: number;
  /** How far the slow wave moves the low-pass, in Hz, and the delay, in seconds. */
  readonly lowPassWaveHz: number;
  readonly delayWaveSeconds: number;
}

/** The whole range: these filters let everything audible through. */
const OPEN = { lowHz: 15, highHz: 21_000 } as const;

/** Where the low-pass of an effect ends up at 100 %. */
const LOW_PASS_HZ: Readonly<Partial<Record<SoundEffect, number>>> = { underwater: 460, 'underwater-wave': 850, 'lo-fi': 3_500, telephone: 3_100 };

export function soundGraphOf(settings: SoundSettings): SoundGraphSettings {
  const { enabled, bands } = settings;
  const effect = enabled ? settings.effect : 'none';
  const share = settings.amount / 100;
  const lowPass = LOW_PASS_HZ[effect];
  return {
    preGain: 10 ** (compensationDb(settings) / 20),
    bandGainsDb: enabled ? bands : PRESETS.flat,
    highPassHz: effect === 'telephone' ? 20 + 660 * share : effect === 'lo-fi' ? 20 + 320 * share : OPEN.lowHz,
    // Pitch is heard on a logarithmic scale, so the filter closes along one.
    lowPassHz: lowPass === undefined ? OPEN.highHz : OPEN.highHz * (lowPass / OPEN.highHz) ** (share ** 0.46),
    directGain: effect === 'reverb' ? 1 - 0.48 * share : 1,
    delaySeconds: effect === 'chorus' ? 0.016 : 0.32,
    feedbackGain: effect === 'echo' ? 0.41 : 0,
    wetGain: effect === 'echo' || effect === 'chorus' ? 0.77 * share : 0,
    spaceGain: effect === 'reverb' ? 1.55 * share : effect === 'underwater' || effect === 'underwater-wave' ? 0.4 * share : 0,
    lowPassWaveHz: effect === 'underwater-wave' ? 650 * share : 0,
    delayWaveSeconds: effect === 'chorus' ? 0.005 * share : 0,
  };
}

/** Settings read back from the browser: anything that is not a valid setting is the default one. */
export function parseSound(raw: unknown): SoundSettings {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_SOUND;
  const { enabled, bands, effect, amount } = raw as Partial<Record<keyof SoundSettings, unknown>>;
  const values = Array.isArray(bands) && bands.length === EQUALIZER_BANDS_HZ.length ? bands.map((value) => (typeof value === 'number' ? bandValue(value) : null)) : [null];
  return {
    enabled: typeof enabled === 'boolean' ? enabled : DEFAULT_SOUND.enabled,
    bands: values.every((value) => value !== null) ? values : DEFAULT_SOUND.bands,
    effect: SOUND_EFFECTS.find((known) => known === effect) ?? DEFAULT_SOUND.effect,
    amount: typeof amount === 'number' && Number.isFinite(amount) ? percent(amount) : DEFAULT_SOUND.amount,
  };
}

export const percent = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));
