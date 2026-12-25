import { describe, expect, it } from 'vitest';
import { parseLyrics } from '../domain/lyrics.js';
import { CoverFileInspector } from '../infrastructure/storage/cover-file-inspector.js';

describe('parseLyrics', () => {
  it('LRC: tags are dropped, several times make several lines, all in order', () => {
    expect(parseLyrics('\uFEFF[ar: Synth]\r\n[offset:+0]\r\n[00:12.50] Другий  рядок\r\n[00:01.2][01:02.003]Приспів\r\n[00:20]\r\n')).toEqual({
      synced: true,
      lines: [
        { startMs: 1200, text: 'Приспів' },
        { startMs: 12_500, text: 'Другий рядок' },
        { startMs: 20_000, text: '' },
        { startMs: 62_003, text: 'Приспів' },
      ],
    });
  });

  it('plain lines keep their verses; one line without a time makes the whole text plain', () => {
    const verse = { synced: false, lines: [{ startMs: null, text: 'один' }, { startMs: null, text: '' }, { startMs: null, text: 'два' }] };
    expect(parseLyrics('\nодин\n\nдва\n\n')).toEqual(verse);
    expect(parseLyrics('[00:01.00]один\n\nдва')).toEqual(verse);
  });

  it('nothing to read is no text', () => {
    for (const source of ['', ' \n ', '[ar:x]', '[00:01.00]\n[00:02.00]']) expect(parseLyrics(source)).toBeNull();
  });
});

const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};
const webp = (chunk: string, write: (bytes: Buffer) => void) => {
  const bytes = Buffer.alloc(40);
  bytes.write('RIFF', 0, 'latin1');
  bytes.write('WEBP', 8, 'latin1');
  bytes.write(chunk, 12, 'latin1');
  write(bytes);
  return bytes;
};

describe('CoverFileInspector', () => {
  const inspector = new CoverFileInspector();

  it('reads the format and the size of PNG, JPEG and WebP from the bytes', () => {
    expect(inspector.inspect(png(640, 480))).toMatchObject({ extension: 'png', width: 640, height: 480, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    // SOI, an APP0 segment of 4 bytes, a table (DHT) and the progressive frame header.
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc4, 0, 3, 0, 0xff, 0xff, 0xc2, 0, 11, 8, 0x01, 0xe0, 0x02, 0x80, 3, 0, 0]);
    expect(inspector.inspect(jpeg)).toMatchObject({ extension: 'jpg', width: 640, height: 480 });
    expect(inspector.inspect(webp('VP8 ', (bytes) => (bytes.writeUInt16LE(640, 26), bytes.writeUInt16LE(480, 28))))).toMatchObject({ extension: 'webp', width: 640, height: 480 });
    expect(inspector.inspect(webp('VP8L', (bytes) => bytes.writeUInt32LE(639 | (479 << 14), 21)))).toMatchObject({ extension: 'webp', width: 640, height: 480 });
    expect(inspector.inspect(webp('VP8X', (bytes) => (bytes.writeUIntLE(639, 24, 3), bytes.writeUIntLE(479, 27, 3))))).toMatchObject({ extension: 'webp', width: 640, height: 480 });
  });

  it('anything else — or a cut file — is not a cover', () => {
    for (const bytes of [Buffer.from(''), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('GIF89a'), png(0, 480), png(640, 480).subarray(0, 20), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff])]) {
      expect(inspector.inspect(bytes)).toBeNull();
    }
  });
});
