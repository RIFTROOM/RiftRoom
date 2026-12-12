import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AudioFileInspector } from '../infrastructure/storage/audio-file-inspector.js';

/*
 * Minimal but well-formed headers of each format, built here byte by byte. Real encoder output (WAV, FLAC, M4A of
 * afconvert and an MP3) was also checked by hand — docs/implementation/PLAYBACK_MUSIC.md §8; Ogg only by this test.
 */
const inspector = new AudioFileInspector();
const inspect = (bytes: Buffer) => inspector.inspect(bytes);

function wav(seconds: number, { junk = false, rate = 8000 } = {}): Buffer {
  const data = Buffer.alloc(seconds * rate * 2);
  const format = Buffer.alloc(24);
  format.write('fmt ', 0);
  format.writeUInt32LE(16, 4);
  format.writeUInt16LE(1, 8);
  format.writeUInt16LE(1, 10);
  format.writeUInt32LE(rate, 12);
  format.writeUInt32LE(rate * 2, 16);
  const list = Buffer.from('LIST\x03\0\0\0abc\0', 'latin1');
  const head = Buffer.alloc(8);
  head.write('data', 0);
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVE', 'latin1'), ...(junk ? [list] : []), format, head, data]);
}

/** MPEG-1 Layer III, 128 kbit/s, 44.1 kHz, no padding: 417 bytes, 1152 samples. */
function mp3(frames: number, prefix: Buffer = Buffer.alloc(0)): Buffer {
  const frame = Buffer.alloc(417);
  frame.writeUInt32BE(0xff_fb_90_00);
  return Buffer.concat([prefix, ...Array.from({ length: frames }, () => frame)]);
}

const page = (position: bigint, body: Buffer) => {
  const head = Buffer.alloc(28);
  head.write('OggS', 0);
  head.writeBigInt64LE(position, 6);
  head.writeUInt8(1, 26);
  head.writeUInt8(body.length, 27);
  return Buffer.concat([head, body]);
};

const atom = (name: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(name, 4);
  return Buffer.concat([head, body]);
};

describe('AudioFileInspector', () => {
  it('WAV: the duration from the data chunk, also after other chunks; the hash of the bytes', () => {
    const bytes = wav(2, { junk: true });
    expect(inspect(bytes)).toEqual({ mimeType: 'audio/wav', extension: 'wav', durationMs: 2000, sha256: createHash('sha256').update(bytes).digest('hex') });
  });

  it('MP3: counts the frames, after an ID3 tag and without the Info frame', () => {
    const tag = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 0x00]), Buffer.alloc(128, 0x20)]);
    expect(inspect(mp3(100))).toMatchObject({ mimeType: 'audio/mpeg', extension: 'mp3', durationMs: Math.round((100 * 1152 * 1000) / 44_100) });
    const withInfo = mp3(101, tag);
    withInfo.write('Info', tag.length + 36, 'latin1');
    expect(inspect(withInfo)?.durationMs).toBe(Math.round((100 * 1152 * 1000) / 44_100));
  });

  it('FLAC: samples and rate of STREAMINFO', () => {
    const bytes = Buffer.alloc(64);
    bytes.write('fLaC', 0);
    bytes.writeUInt8(0x80, 4);
    bytes.writeBigUInt64BE((44_100n << 44n) | (44_100n * 5n), 18);
    expect(inspect(bytes)).toMatchObject({ mimeType: 'audio/flac', durationMs: 5000 });
  });

  it('Ogg Opus: the position of the last page at 48 kHz, less the pre-skip', () => {
    const id = Buffer.alloc(19);
    id.write('OpusHead', 0);
    id.writeUInt16LE(312, 10);
    expect(inspect(Buffer.concat([page(0n, id), page(48_000n * 4n + 312n, Buffer.alloc(8))]))).toMatchObject({ mimeType: 'audio/ogg', durationMs: 4000 });
  });

  it('M4A: time scale and duration of moov/mvhd', () => {
    const mvhd = Buffer.alloc(100);
    mvhd.writeUInt32BE(1000, 12);
    mvhd.writeUInt32BE(7500, 16);
    const bytes = Buffer.concat([atom('ftyp', Buffer.from('M4A \0\0\0\0', 'latin1')), atom('mdat', Buffer.alloc(50)), atom('moov', atom('mvhd', mvhd))]);
    expect(inspect(bytes)).toMatchObject({ mimeType: 'audio/mp4', extension: 'm4a', durationMs: 7500 });
  });

  it.each([
    ['nothing', Buffer.alloc(0)],
    ['a few bytes', Buffer.from('RIFF')],
    ['HTML named .mp3', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['a WAV without sound', wav(0)],
    ['one stray MP3 sync word', mp3(1)],
    ['a FLAC cut inside its header', Buffer.from('fLaC\0\0')],
    ['an MP4 without moov', Buffer.from('\0\0\0\x10ftypM4A \0\0\0\0', 'latin1')],
  ])('%s is not audio', (_case, bytes) => {
    expect(inspect(bytes)).toBeNull();
  });
});
