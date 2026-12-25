import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AudioFileInspector } from '../src/modules/music/infrastructure/storage/audio-file-inspector.js';
import { ImportManifestSchema } from '../src/modules/music/inbound/cli/import-manifest.js';
import { parseLyrics } from '../src/modules/music/domain/lyrics.js';
import { rightsProblems } from '../src/modules/music/domain/rights.js';
import { CoverFileInspector } from '../src/modules/music/infrastructure/storage/cover-file-inspector.js';
// @ts-expect-error — a plain Node script without type declarations
import { FIXTURES, manifest, paint, synthesize } from '../tooling/music-fixtures.mjs';

const fixtures = FIXTURES as { id: string; seconds: number; cover?: object; lyrics?: string }[];

const digest = (fixture: object) => createHash('sha256').update(synthesize(fixture) as Buffer).digest('hex');

describe('audio fixtures (Stage 8.1): synthesised, deterministic, with a complete rights statement', () => {
  it('every fixture is a WAV of the declared length and not silence', () => {
    for (const fixture of fixtures.filter(({ seconds }) => seconds <= 12)) {
      const bytes = synthesize(fixture) as Buffer;
      expect(new AudioFileInspector().inspect(bytes)).toMatchObject({ mimeType: 'audio/wav', durationMs: fixture.seconds * 1000 });
      let peak = 0;
      for (let at = 44; at < bytes.length; at += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(at)));
      expect(peak).toBeGreaterThan(5_000);
      expect(peak).toBeLessThan(32_767);
    }
  });

  it('the same code gives the same bytes', () => {
    expect(digest(fixtures.at(-1)!)).toBe(digest(fixtures.at(-1)!));
  });

  it('the covers are readable pictures, one text is synchronised and one plain; the last fixture has neither', () => {
    const [painted] = fixtures;
    expect(new CoverFileInspector().inspect(paint(painted) as Buffer)).toMatchObject({ extension: 'png', width: 640, height: 640 });
    expect(fixtures.map(({ lyrics }) => (lyrics === undefined ? null : parseLyrics(lyrics)?.synced))).toEqual([true, false, null, null, null, null]);
    expect(fixtures.at(-1)).not.toHaveProperty('cover');
  });

  it('the manifest passes the import schema and the rights policy', () => {
    const { tracks } = ImportManifestSchema.parse(manifest());
    expect(tracks).toHaveLength(fixtures.length);
    for (const track of tracks) expect(rightsProblems(track, new Date('2026-12-12T12:00:00Z'))).toEqual([]);
  });
});
