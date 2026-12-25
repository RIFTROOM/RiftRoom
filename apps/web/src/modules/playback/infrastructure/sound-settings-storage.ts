import type { SoundSettingsStorage } from '../application/ports/sound-processor.port';

const KEY = 'sound';

/** The sound settings in the browser's storage (structural: the module does not import `platform/`, rule F4). */
export function createSoundSettingsStorage(storage: { get(key: string): string | null; set(key: string, value: string): void }): SoundSettingsStorage {
  return {
    load() {
      try {
        return JSON.parse(storage.get(KEY) ?? 'null') as unknown;
      } catch {
        return null;
      }
    },
    save: (settings) => storage.set(KEY, JSON.stringify(settings)),
  };
}
