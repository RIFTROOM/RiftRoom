#!/usr/bin/env node
// Synthesises RIFTROOM's audio fixtures (Stage 8.1), their covers and texts, and their import manifest. Every sample and
// every pixel is computed here from sine waves, and the texts are written for these fixtures: no recording, sample, loop,
// preset, MIDI file, photo, model or third-party material is involved, and no existing melody is followed. Deterministic:
// the same code gives byte-identical files (test/music-fixtures.test.ts), so they are never committed — run this
// instead. For development and tests only; not a release.
//
// Usage: npm run music:fixtures --workspace @riftroom/api -- <directory outside the repository or git-ignored>
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const SAMPLE_RATE = 22_050;
const COVER_SIDE = 640;

/** One line every six seconds: the text the synchronised lyrics are tested with. */
const DRONE_LYRICS = [
  'Одна хвиля стоїть на місці',
  'Друга ледь помітно пливе',
  'Крок на квінту, ніби сходами вгору',
  'Октава відчиняє вікно',
  'І знову на квінту, без поспіху',
  'Низький тон тримає підлогу',
  '',
  'Три секунди на кожен крок',
  'Між кроками — трохи тиші',
  'Синусоїда не знає слів',
  'Тому ці слова пише код',
  'Останній оберт перед кінцем',
  'І хвиля повільно згасає',
]
  .map((line, index) => `[${String(Math.floor((index * 6) / 60)).padStart(2, '0')}:${String((index * 6) % 60).padStart(2, '0')}.00]${line}`)
  .join('\n');

/**
 * `steps` are semitones from `root` (Hz), played one after another for `beat` seconds each, over a quiet drone.
 * `cover` — three RGB colours of the picture; the last fixture has neither a cover, a genre nor a text on purpose.
 */
export const FIXTURES = Object.freeze([
  { id: 'fixture-long-drone', title: 'Тестовий дрон', artists: ['RIFTROOM Synth'], genre: 'Ембієнт', seconds: 90, root: 110, beat: 3, steps: [0, 7, 12, 7], cover: [[18, 32, 74], [92, 70, 168], [236, 142, 122]], lyrics: `[ar:RIFTROOM Synth]\n${DRONE_LYRICS}\n` },
  { id: 'fixture-slow-steps', title: 'Повільні кроки', artists: ['RIFTROOM Synth'], genre: 'Ембієнт', seconds: 30, root: 146.83, beat: 1.5, steps: [0, 5, 7, 5], cover: [[10, 48, 52], [38, 128, 120], [214, 224, 168]], lyrics: 'Крок, і ще один крок\nКварта, квінта, кварта\n\nПовільно додому\n' },
  { id: 'fixture-wide-steps', title: 'Широкі кроки', artists: ['RIFTROOM Synth', 'Sine Duo'], genre: 'Електроніка', seconds: 20, root: 130.81, beat: 1, steps: [0, 12, 7, 19], cover: [[58, 12, 40], [196, 54, 88], [250, 186, 96]] },
  { id: 'fixture-even-pulse', title: 'Even Pulse 100%', artists: ['Sine Duo'], genre: 'Електроніка', seconds: 12, root: 196, beat: 0.5, steps: [0, 0, 7, 7], cover: [[240, 240, 236], [190, 206, 220], [120, 146, 178]] },
  { id: 'fixture-short-one', title: 'Коротка нота', artists: ['Sine Duo'], genre: 'Мінімал', seconds: 3, root: 220, beat: 1.5, steps: [0, 7], cover: [[26, 26, 32], [70, 78, 100], [150, 120, 190]] },
  { id: 'fixture-short-two', title: 'Друга коротка нота', artists: ['Sine Duo'], seconds: 3, root: 261.63, beat: 1.5, steps: [7, 0] },
]);

/** 16-bit mono PCM WAV. */
export function synthesize({ seconds, root, beat, steps }) {
  const samples = Math.round(seconds * SAMPLE_RATE);
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + samples * 2, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(1, 22); // mono
  bytes.writeUInt32LE(SAMPLE_RATE, 24);
  bytes.writeUInt32LE(SAMPLE_RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index += 1) {
    const time = index / SAMPLE_RATE;
    const step = Math.floor(time / beat);
    const within = time - step * beat;
    const frequency = root * 2 ** (steps[step % steps.length] / 12);
    const envelope = Math.min(1, within / 0.05) * Math.min(1, (beat - within) / 0.1);
    const edges = Math.min(1, time / 0.05, (seconds - time) / 0.2);
    const tone = Math.sin(2 * Math.PI * frequency * time) + 0.3 * Math.sin(4 * Math.PI * frequency * time);
    const drone = Math.sin(2 * Math.PI * (root / 2) * time);
    const value = edges * (0.22 * envelope * tone + 0.12 * drone);
    bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32_767), 44 + index * 2);
  }
  return bytes;
}

/** An RGB PNG: slow interfering waves between three colours. */
export function paint({ root, cover: [low, middle, high] }) {
  const rows = Buffer.alloc((COVER_SIDE * 3 + 1) * COVER_SIDE);
  const turn = root / 40;
  let at = 0;
  for (let y = 0; y < COVER_SIDE; y += 1) {
    at += 1; // the filter byte of the row: none
    for (let x = 0; x < COVER_SIDE; x += 1) {
      const [u, v] = [x / COVER_SIDE - 0.5, y / COVER_SIDE - 0.5];
      const wave = Math.sin(5 * (u * Math.cos(turn) + v * Math.sin(turn)) + 1.6 * Math.sin(4 * v + turn)) + Math.sin(7 * Math.hypot(u - 0.2, v + 0.25) + turn);
      const mix = (wave + 2) / 4;
      const [from, to, share] = mix < 0.5 ? [low, middle, mix * 2] : [middle, high, mix * 2 - 1];
      for (let channel = 0; channel < 3; channel += 1) rows[at++] = Math.round(from[channel] + (to[channel] - from[channel]) * share);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(COVER_SIDE, 0);
  header.writeUInt32BE(COVER_SIDE, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const bytes = Buffer.alloc(body.length + 8);
  bytes.writeUInt32BE(data.length, 0);
  body.copy(bytes, 4);
  bytes.writeUInt32BE(crc32(body), body.length + 4);
  return bytes;
}

/** The manifest of the fixtures — also the example of a complete rights statement. */
export function manifest() {
  return {
    version: 1,
    tracks: FIXTURES.map(({ id, title, artists, genre, cover, lyrics }) => ({
      id,
      file: `${id}.wav`,
      title,
      artists,
      album: 'RIFTROOM Test Fixtures',
      ...(genre && { genre }),
      ...(cover && { cover: `${id}.png` }),
      ...(lyrics && { lyrics: `${id}.lrc` }),
      origin: {
        kind: 'synthesized',
        tool: 'apps/api/tooling/music-fixtures.mjs',
        createdAt: '2026-12-12',
        notes: 'Computed from sine waves; no recording, sample, model or third-party material.',
      },
      rights: {
        license: 'LicenseRef-RIFTROOM-Test-Fixture',
        holder: 'RIFTROOM',
        basis: 'Generated by this repository for its own development and tests. Not part of the product catalogue, not for release.',
        streamingAllowed: true,
        thirdPartyMaterial: false,
      },
      approval: { approvedBy: 'RIFTROOM test suite', approvedAt: '2026-12-12T00:00:00Z' },
    })),
  };
}

export async function writeFixtures(directory) {
  await mkdir(directory, { recursive: true });
  for (const fixture of FIXTURES) {
    await writeFile(join(directory, `${fixture.id}.wav`), synthesize(fixture));
    if (fixture.cover) await writeFile(join(directory, `${fixture.id}.png`), paint(fixture));
    if (fixture.lyrics) await writeFile(join(directory, `${fixture.id}.lrc`), fixture.lyrics);
  }
  const path = join(directory, 'manifest.json');
  await writeFile(path, `${JSON.stringify(manifest(), null, 2)}\n`);
  return path;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) {
    console.error('Usage: npm run music:fixtures --workspace @riftroom/api -- <directory>');
    process.exit(2);
  }
  process.stdout.write(`${await writeFixtures(resolve(process.env.INIT_CWD ?? process.cwd(), target))}\n`);
}
