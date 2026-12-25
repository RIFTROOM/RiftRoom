/*
 * Where the bytes of the local library — audio and covers — live (Stage 8.1). Dev: a directory (FileSystemAudioStorage). Later an
 * S3-compatible bucket: `stat` = HeadObject, `read` = GetObject with a Range, `put` = PutObject — nothing here assumes
 * a file system. Keys are content-addressed, so an object is never overwritten with other bytes.
 */
export interface AudioStorage {
  /** Idempotent. A reader never sees a half-written object. */
  put(key: string, bytes: Uint8Array): Promise<void>;
  /** null — there is no such object. */
  stat(key: string): Promise<{ readonly size: number } | null>;
  /**
   * Opens the object, or the bytes `start`–`end` of it (both included). Rejects with AudioObjectMissingError when there
   * is none. The caller reads the stream to its end or destroys it.
   */
  read(key: string, range?: { readonly start: number; readonly end: number }): Promise<AudioStream>;
}

/** A readable byte stream that can be abandoned (Node's Readable, structurally). */
export interface AudioStream extends AsyncIterable<Uint8Array> {
  destroy(): unknown;
}

export const AUDIO_STORAGE = Symbol('AudioStorage');

export class AudioObjectMissingError extends Error {
  override readonly name = 'AudioObjectMissingError';

  constructor() {
    super('The audio object is not in the storage');
  }
}
