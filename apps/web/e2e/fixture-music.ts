import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_TRACKS, demoTracks } from '../src/test/demo/tracks';

const RATE = 8_000;

/** Silence of the given length: WAV, 8-bit mono. */
function silence(milliseconds: number): Buffer {
  const samples = Math.round((milliseconds / 1000) * RATE);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(36 + samples, 4);
  header.write('WAVEfmt ', 8, 'latin1');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(samples, 40);
  return Buffer.concat([header, Buffer.alloc(samples, 128)]);
}

/** The local music folder of the browser tests: the fixture tracks with silence for a recording. Made once. */
export function writeFixtureMusic(directory: string): void {
  const list = join(directory, 'library.json');
  if (existsSync(list)) return;
  mkdirSync(directory, { recursive: true });
  for (const { title, durationMs, coverUrl, lyrics } of demoTracks()) {
    writeFileSync(join(directory, `${title}.wav`), silence(durationMs!));
    writeFileSync(join(directory, `${title}.svg`), decodeURIComponent(coverUrl!.slice(coverUrl!.indexOf(',') + 1)));
    if (lyrics !== null) writeFileSync(join(directory, `${title}.lrc`), lyrics);
  }
  writeFileSync(list, JSON.stringify({ tracks: Object.fromEntries(DEMO_TRACKS.map(({ title, artists, genre }) => [title, { artists, genre }])) }));
}
