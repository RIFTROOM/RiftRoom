import { createHash } from 'node:crypto';
import type { CoverInspector, InspectedCover } from '../../application/ports/cover-inspector.port.js';

type Picture = Omit<InspectedCover, 'sha256'>;

/** What a cover file really is, from its own bytes: the format and the size in pixels. No decoding, no dependency. */
export class CoverFileInspector implements CoverInspector {
  inspect(input: Uint8Array): InspectedCover | null {
    const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    let picture: Picture | null;
    try {
      picture = readPng(bytes) ?? readJpeg(bytes) ?? readWebp(bytes);
    } catch (error) {
      // A header that points past the end of the file.
      if (!(error instanceof RangeError)) throw error;
      picture = null;
    }
    if (picture === null || picture.width === 0 || picture.height === 0) return null;
    return { ...picture, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG: IHDR always comes first. */
function readPng(bytes: Buffer): Picture | null {
  if (!bytes.subarray(0, 8).equals(PNG) || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { extension: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** JPEG: the first "start of frame" segment (C0–CF without C4, C8 and CC, which are tables). */
function readJpeg(bytes: Buffer): Picture | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; ; ) {
    if (bytes.readUInt8(at) !== 0xff) return null;
    const marker = bytes.readUInt8(at + 1);
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { extension: 'jpg', height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    }
    at += 2 + bytes.readUInt16BE(at + 2);
  }
}

/** WebP: lossy (VP8), lossless (VP8L) and extended (VP8X). */
function readWebp(bytes: Buffer): Picture | null {
  if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP') return null;
  switch (bytes.toString('latin1', 12, 16)) {
    case 'VP8 ':
      return { extension: 'webp', width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    case 'VP8L': {
      const size = bytes.readUInt32LE(21);
      return { extension: 'webp', width: (size & 0x3fff) + 1, height: ((size >>> 14) & 0x3fff) + 1 };
    }
    case 'VP8X':
      return { extension: 'webp', width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    default:
      return null;
  }
}
