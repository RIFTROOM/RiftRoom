import { z } from 'zod';
import { AUDIO_ORIGINS } from '../../domain/rights.js';

/*
 * The import manifest (docs/implementation/PLAYBACK_MUSIC.md §4): a JSON file next to the audio files. Strict — a
 * misspelt or unknown field is an error, so a rights statement cannot get lost silently.
 */
const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => text(max).nullable().default(null);
const day = z.iso.date();

/** A plain file name or a relative path below the manifest's directory. */
const relativeFile = text(300).refine((path) => !path.startsWith('/') && !path.includes('\\') && !path.split('/').includes('..'), {
  error: 'must be a relative path inside the directory of the manifest',
});

const ManifestTrackSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, { error: 'must be a slug: lower-case Latin letters, digits and "-"' }),
    file: relativeFile,
    title: text(200),
    artists: z.array(text(120)).min(1).max(10),
    album: optionalText(200),
    genre: optionalText(60),
    /** JPEG, PNG or WebP; `rights` and `approval` cover it too. */
    cover: relativeFile.nullable().default(null),
    /** The text of the track, UTF-8: LRC (synchronised) or plain lines; `rights` and `approval` cover it too. */
    lyrics: relativeFile.nullable().default(null),
    origin: z.object({ kind: z.enum(AUDIO_ORIGINS), tool: optionalText(200), createdAt: day, notes: optionalText(4000) }).strict(),
    rights: z
      .object({
        license: text(100).regex(/^[A-Za-z0-9.+-]+$/, { error: 'must be an SPDX licence id or LicenseRef-…' }),
        holder: text(200),
        basis: text(2000),
        termsUrl: z.url({ protocol: /^https$/ }).nullable().default(null),
        termsCheckedAt: day.nullable().default(null),
        streamingAllowed: z.boolean(),
        thirdPartyMaterial: z.boolean(),
        attribution: optionalText(300),
      })
      .strict(),
    approval: z.object({ approvedBy: text(100), approvedAt: z.iso.datetime({ offset: true }) }).strict(),
  })
  .strict();

export const ImportManifestSchema = z
  .object({ version: z.literal(1), tracks: z.array(ManifestTrackSchema).min(1).max(1000) })
  .strict()
  .superRefine(({ tracks }, context) => {
    const seen = new Set<string>();
    for (const [index, { id }] of tracks.entries()) {
      if (seen.has(id)) context.addIssue({ code: 'custom', path: ['tracks', index, 'id'], message: `"${id}" is used twice` });
      seen.add(id);
    }
  });

export type ImportManifest = z.infer<typeof ImportManifestSchema>;
export type ManifestTrack = ImportManifest['tracks'][number];
