import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AudioObjectMissingError, type AudioStream } from '../application/ports/audio-storage.port.js';
import { FileSystemAudioStorage } from '../infrastructure/storage/file-system-audio-storage.js';

const hash = 'ab'.repeat(32);
const KEY = `audio/ab/${hash}.wav`;
const BYTES = Buffer.from(Array.from({ length: 256 }, (_, index) => index));

async function drain(stream: AudioStream): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

describe('FileSystemAudioStorage', () => {
  let directory: string;
  let storage: FileSystemAudioStorage;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'riftroom-audio-'));
    storage = new FileSystemAudioStorage(join(directory, 'library'));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  it('stores an object, tells its size and reads it whole or in part', async () => {
    expect(await storage.stat(KEY)).toBeNull();
    await storage.put(KEY, BYTES);
    expect(await storage.stat(KEY)).toEqual({ size: 256 });
    expect(await drain(await storage.read(KEY))).toEqual(BYTES);
    expect(await drain(await storage.read(KEY, { start: 10, end: 19 }))).toEqual(BYTES.subarray(10, 20));
  });

  it('putting it again changes nothing and leaves no temporary file; a damaged object is replaced', async () => {
    await Promise.all([storage.put(KEY, BYTES), storage.put(KEY, BYTES)]);
    await storage.put(KEY, BYTES);
    const folder = join(directory, 'library', 'audio', 'ab');
    expect(await readdir(folder)).toEqual([`${hash}.wav`]);
    await writeFile(join(folder, `${hash}.wav`), 'cut');
    await storage.put(KEY, BYTES);
    expect(await drain(await storage.read(KEY))).toEqual(BYTES);
  });

  it('a missing object is AudioObjectMissingError before any byte', async () => {
    await expect(storage.read(KEY)).rejects.toBeInstanceOf(AudioObjectMissingError);
  });

  it.each(['../../etc/passwd', `audio/ab/../../../${hash}.wav`, '/etc/passwd', `audio/ab/${hash}.wav/..`, `other/ab/${hash}.wav`])(
    'refuses the key %s',
    async (key) => {
      await expect(storage.stat(key)).rejects.toThrow('Invalid audio storage key');
      await expect(storage.put(key, BYTES)).rejects.toThrow('Invalid audio storage key');
      await expect(storage.read(key)).rejects.toThrow('Invalid audio storage key');
    },
  );
});
