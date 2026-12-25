import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { AudioObjectMissingError, type AudioStorage, type AudioStream } from '../../application/ports/audio-storage.port.js';

/** The only keys there are: no separator trick, no `..`, nothing outside `<root>/audio/` and `<root>/covers/`. */
const KEY = /^(?:audio|covers)\/[0-9a-f]{2}\/[0-9a-f]{64}\.[a-z0-9]{2,4}$/;

/** AudioStorage in a local directory — development and tests (an S3 adapter comes with deployment, Stage 14). */
export class FileSystemAudioStorage implements AudioStorage {
  private readonly root: string;

  constructor(directory: string) {
    this.root = resolve(directory);
  }

  async put(key: string, bytes: Uint8Array): Promise<void> {
    const path = this.pathOf(key);
    // The key is the hash of the bytes: an object that is there with this size is the same object.
    if ((await this.stat(key))?.size === bytes.byteLength) return;
    await mkdir(dirname(path), { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      const file = await open(temporary, 'wx');
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, path);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async stat(key: string): Promise<{ size: number } | null> {
    try {
      const found = await stat(this.pathOf(key));
      return found.isFile() ? { size: found.size } : null;
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }
  }

  async read(key: string, range?: { start: number; end: number }): Promise<AudioStream> {
    const stream = createReadStream(this.pathOf(key), range ? { start: range.start, end: range.end } : {});
    // Opened before it is handed out: a missing file is an answer, not a stream that breaks after the headers.
    await new Promise<void>((opened, failed) => {
      stream.once('open', () => opened());
      stream.once('error', (error) => failed(isMissing(error) ? new AudioObjectMissingError() : error));
    });
    return stream;
  }

  private pathOf(key: string): string {
    if (!KEY.test(key)) throw new Error('Invalid audio storage key');
    return join(this.root, ...key.split('/'));
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && (error.code === 'ENOENT' || error.code === 'ENOTDIR');
}
