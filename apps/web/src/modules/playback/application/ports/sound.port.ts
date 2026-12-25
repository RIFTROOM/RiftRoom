import type { SoundEffect, SoundPreset, SoundSettings } from '../../domain/sound';

export interface SoundState extends SoundSettings {
  /** The preset the bands match; null — the listener's own setting. */
  readonly preset: SoundPreset | null;
  /** 0 or less: how much the player turns the track down so that raised bands do not clip. */
  readonly compensationDb: number;
  /** false — this browser (or the demo) cannot process sound: the settings are kept, nothing is heard of them. */
  readonly supported: boolean;
}

/**
 * SoundPort — the equalizer, the effect and the live spectrum of the tab's one player. The settings belong to this
 * device, not to the account.
 */
export interface SoundPort {
  /** The same object until something changes (useSyncExternalStore). */
  getState(): SoundState;
  subscribe(listener: () => void): () => void;
  setBand(index: number, valueDb: number): void;
  setPreset(preset: SoundPreset): void;
  setEffect(effect: SoundEffect): void;
  /** 0–100. */
  setAmount(amount: number): void;
  setEnabled(enabled: boolean): void;
  /** Flat bands, no effect, processing on. */
  reset(): void;
  /**
   * The listener opened the sound settings: the spectrum is needed. Until then — or until a setting asks for it — the
   * player works without an audio graph.
   */
  activate(): void;
  /**
   * Fills `levels` (0…1, from the lowest frequency to the highest, on a logarithmic scale) with what is heard now;
   * false — there is nothing to show.
   */
  readSpectrum(levels: Float32Array): boolean;
}
