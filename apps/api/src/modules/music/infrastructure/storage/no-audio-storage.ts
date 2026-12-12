import { AudioObjectMissingError, type AudioStorage } from '../../application/ports/audio-storage.port.js';

/** No RIFTROOM_MUSIC_STORAGE_DIR: nothing is stored, and a write is refused instead of going nowhere. */
export class NoAudioStorage implements AudioStorage {
  put(): Promise<void> {
    return Promise.reject(new Error('No audio storage is configured (RIFTROOM_MUSIC_STORAGE_DIR)'));
  }

  stat(): Promise<null> {
    return Promise.resolve(null);
  }

  read(): Promise<never> {
    return Promise.reject(new AudioObjectMissingError());
  }
}
