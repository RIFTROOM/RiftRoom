import { createHash } from 'node:crypto';
import type { AudioInspector, InspectedAudio } from '../../application/ports/audio-inspector.port.js';

/*
 * What an audio file really is, from its own bytes: container, MIME type and duration. Only what the import needs of
 * each format — no decoding, no dependency. Anything unexpected reads as "not audio" (null), never as a guess.
 */
interface Format {
  readonly mimeType: string;
  readonly extension: string;
  readonly seconds: number | null;
}

const ascii = (bytes: Buffer, start: number, length: number) => bytes.toString('latin1', start, start + length);

export class AudioFileInspector implements AudioInspector {
  inspect(input: Uint8Array): InspectedAudio | null {
    const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    let format: Format | null;
    try {
      format = readWav(bytes) ?? readFlac(bytes) ?? readOgg(bytes) ?? readMp4(bytes) ?? readMp3(bytes);
    } catch (error) {
      // A header that points past the end of the file.
      if (!(error instanceof RangeError)) throw error;
      format = null;
    }
    const durationMs = Math.round((format?.seconds ?? 0) * 1000);
    if (!format || !Number.isSafeInteger(durationMs) || durationMs <= 0) return null;
    return { mimeType: format.mimeType, extension: format.extension, durationMs, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
}

/** RIFF/WAVE: the `fmt ` byte rate and the size of the `data` chunk. */
function readWav(bytes: Buffer): Format | null {
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') return null;
  let byteRate = 0;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = bytes.readUInt32LE(at + 4);
    const name = ascii(bytes, at, 4);
    if (name === 'fmt ') byteRate = bytes.readUInt32LE(at + 16);
    if (name === 'data') {
      const present = Math.min(size, bytes.length - at - 8);
      return { mimeType: 'audio/wav', extension: 'wav', seconds: byteRate > 0 ? present / byteRate : null };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/** FLAC: sample rate and total samples of the STREAMINFO block, which always comes first. */
function readFlac(bytes: Buffer): Format | null {
  if (ascii(bytes, 0, 4) !== 'fLaC' || (bytes.readUInt8(4) & 0x7f) !== 0) return null;
  const packed = bytes.readBigUInt64BE(18);
  const sampleRate = Number(packed >> 44n);
  const samples = Number(packed & 0xfffffffffn);
  return { mimeType: 'audio/flac', extension: 'flac', seconds: sampleRate > 0 && samples > 0 ? samples / sampleRate : null };
}

/** Ogg (Opus or Vorbis): the sample position of the last page. */
function readOgg(bytes: Buffer): Format | null {
  if (ascii(bytes, 0, 4) !== 'OggS') return null;
  const head = 27 + bytes.readUInt8(26);
  const opus = ascii(bytes, head, 8) === 'OpusHead';
  const vorbis = ascii(bytes, head + 1, 6) === 'vorbis';
  const rate = opus ? 48_000 : vorbis ? bytes.readUInt32LE(head + 12) : 0;
  const preSkip = opus ? bytes.readUInt16LE(head + 10) : 0;
  const last = bytes.lastIndexOf('OggS');
  const samples = Number(bytes.readBigInt64LE(last + 6)) - preSkip;
  return { mimeType: 'audio/ogg', extension: 'ogg', seconds: rate > 0 && samples > 0 ? samples / rate : null };
}

/** MP4 / M4A: `moov` → `mvhd` (time scale and duration). */
function readMp4(bytes: Buffer): Format | null {
  if (ascii(bytes, 4, 4) !== 'ftyp') return null;
  const moov = box(bytes, 'moov', 0, bytes.length);
  const mvhd = moov && box(bytes, 'mvhd', moov.start, moov.end);
  if (!mvhd) return null;
  const long = bytes.readUInt8(mvhd.start) === 1;
  const timescale = bytes.readUInt32BE(mvhd.start + (long ? 20 : 12));
  const duration = long ? Number(bytes.readBigUInt64BE(mvhd.start + 24)) : bytes.readUInt32BE(mvhd.start + 16);
  return { mimeType: 'audio/mp4', extension: 'm4a', seconds: timescale > 0 ? duration / timescale : null };
}

function box(bytes: Buffer, name: string, from: number, to: number): { start: number; end: number } | null {
  for (let at = from; at + 8 <= to; ) {
    const short = bytes.readUInt32BE(at);
    const header = short === 1 ? 16 : 8;
    const size = short === 1 ? Number(bytes.readBigUInt64BE(at + 8)) : short === 0 ? to - at : short;
    if (size < header) return null;
    if (ascii(bytes, at + 4, 4) === name) return { start: at + header, end: Math.min(at + size, to) };
    at += size;
  }
  return null;
}

const MP3_BITRATES = {
  // kbit/s by index, MPEG-1 and MPEG-2/2.5, Layer III.
  v1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
} as const;
const MP3_SAMPLE_RATES = [44_100, 48_000, 32_000] as const;

interface Mp3Frame {
  readonly length: number;
  readonly samples: number;
  readonly sampleRate: number;
}

function mp3Frame(bytes: Buffer, at: number): Mp3Frame | null {
  if (at + 4 > bytes.length || bytes.readUInt16BE(at) >>> 5 !== 0x7ff) return null;
  const version = (bytes.readUInt8(at + 1) >> 3) & 3; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
  const layer = (bytes.readUInt8(at + 1) >> 1) & 3; // 1 = Layer III
  const third = bytes.readUInt8(at + 2);
  const bitrate = MP3_BITRATES[version === 3 ? 'v1' : 'v2'][third >> 4];
  const baseRate = MP3_SAMPLE_RATES[(third >> 2) & 3];
  if (version === 1 || layer !== 1 || !bitrate || !baseRate) return null;
  const sampleRate = version === 3 ? baseRate : version === 2 ? baseRate / 2 : baseRate / 4;
  const samples = version === 3 ? 1152 : 576;
  return { length: Math.floor(((samples / 8) * bitrate * 1000) / sampleRate) + ((third >> 1) & 1), samples, sampleRate };
}

/** MP3: every frame is counted (right for variable bit rates too); three in a row are needed to believe it is MP3. */
function readMp3(bytes: Buffer): Format | null {
  let at = 0;
  if (ascii(bytes, 0, 3) === 'ID3') {
    const size = [6, 7, 8, 9].reduce((total, index) => (total << 7) | (bytes.readUInt8(index) & 0x7f), 0);
    at = 10 + size + ((bytes.readUInt8(5) & 0x10) !== 0 ? 10 : 0);
    // Some encoders pad the tag with zeroes.
    while (at < bytes.length && bytes.readUInt8(at) === 0) at += 1;
  }
  let seconds = 0;
  let frames = 0;
  for (let frame = mp3Frame(bytes, at); frame; frame = mp3Frame(bytes, at)) {
    // The Xing / Info header frame carries no sound.
    const info = frames === 0 && /Xing|Info/.test(ascii(bytes, at, Math.min(frame.length, 64)));
    if (!info) seconds += frame.samples / frame.sampleRate;
    frames += 1;
    at += frame.length;
  }
  return frames < 3 ? null : { mimeType: 'audio/mpeg', extension: 'mp3', seconds };
}
