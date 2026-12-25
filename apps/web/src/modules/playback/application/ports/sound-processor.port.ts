import type { SoundGraphSettings } from '../../domain/sound';

/** What turns the settings into sound (Web Audio). */
export interface SoundProcessor {
  readonly supported: boolean;
  apply(settings: SoundGraphSettings): void;
  /** From now on the sound goes through the graph. Best called inside a user's action: browsers start audio only then. */
  require(): void;
  readSpectrum(levels: Float32Array): boolean;
}

export interface SoundSettingsStorage {
  /** Whatever was saved, unchecked; null — nothing. */
  load(): unknown;
  save(settings: unknown): void;
}
