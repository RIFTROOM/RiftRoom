import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { ApiConfigError } from './api-config.js';

const STORAGE_DIR_REQUIREMENT = 'must be an absolute path to the directory with the audio library';

/**
 * The music part of the environment (Stage 8), read only when the `music` module is activated.
 *
 * - `RIFTROOM_MUSIC_STORAGE_DIR` — where the local audio library keeps its files (development; S3 comes with
 *   deployment). Unset: the `local-audio` provider is not active, so the catalogue is empty and nothing plays — the API
 *   starts all the same. Keep it outside the repository: audio is never committed.
 */
export const MusicEnvSchema = z.object({
  RIFTROOM_MUSIC_STORAGE_DIR: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().refine(isAbsolute, { error: STORAGE_DIR_REQUIREMENT }).optional(),
  ),
});

export interface MusicConfig {
  /** null — no local audio library in this process. */
  readonly storageDir: string | null;
}

export function loadMusicConfig(env: Readonly<Record<string, string | undefined>>): MusicConfig {
  const result = MusicEnvSchema.safeParse(env);
  if (!result.success) throw new ApiConfigError([{ key: 'RIFTROOM_MUSIC_STORAGE_DIR', requirement: STORAGE_DIR_REQUIREMENT }]);
  return Object.freeze({ storageDir: result.data.RIFTROOM_MUSIC_STORAGE_DIR ?? null });
}
