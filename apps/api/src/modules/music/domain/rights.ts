/*
 * The rights policy of RIFTROOM's own audio library (Stage 8.1, docs/implementation/PLAYBACK_MUSIC.md §4).
 *
 * A file enters the library only with a recorded origin, a licence or other basis for using it, and the approval of a
 * person. Having been made by an AI is an origin, not a permission: such a track needs the generator, the terms it was
 * made under and the date somebody read them. The code checks that the statement is complete and consistent — it cannot
 * and does not judge whether it is true; that is what the approval is for.
 */
export const AUDIO_ORIGINS = ['synthesized', 'ai_generated', 'original_recording', 'licensed'] as const;
export type AudioOrigin = (typeof AUDIO_ORIGINS)[number];

export interface RightsStatement {
  readonly origin: {
    readonly kind: AudioOrigin;
    /** The generator, synthesiser or recording setup, with its version or plan. */
    readonly tool: string | null;
    /** ISO date. */
    readonly createdAt: string;
    readonly notes: string | null;
  };
  readonly rights: {
    /** SPDX id or LicenseRef-*. */
    readonly license: string;
    readonly holder: string;
    /** Why RIFTROOM may stream this file, in words. */
    readonly basis: string;
    /** The terms or licence that were read (https). */
    readonly termsUrl: string | null;
    /** ISO date on which they were read. */
    readonly termsCheckedAt: string | null;
    readonly streamingAllowed: boolean;
    /** Samples, melodies, lyrics or voices of somebody else. */
    readonly thirdPartyMaterial: boolean;
    readonly attribution: string | null;
  };
  readonly approval: {
    readonly approvedBy: string;
    /** ISO date-time. */
    readonly approvedAt: string;
  };
}

/** Licences that require a credit (CC BY and its variants). */
const NEEDS_ATTRIBUTION = /^CC-BY(-|$)/i;

/** What is missing or contradictory; an empty list means the file may be imported. */
export function rightsProblems({ origin, rights, approval }: RightsStatement, now: Date): string[] {
  const problems: string[] = [];
  if (!rights.streamingAllowed) problems.push('rights.streamingAllowed must be true: the basis has to cover streaming to RIFTROOM users');
  if (Date.parse(approval.approvedAt) > now.getTime()) problems.push('approval.approvedAt is in the future');
  if (Date.parse(origin.createdAt) > now.getTime()) problems.push('origin.createdAt is in the future');
  if (rights.thirdPartyMaterial && origin.kind !== 'licensed') {
    problems.push('rights.thirdPartyMaterial is true: only origin.kind "licensed" may contain somebody else\'s material');
  }
  if (NEEDS_ATTRIBUTION.test(rights.license) && rights.attribution === null) problems.push(`rights.attribution is required by ${rights.license}`);
  if (origin.kind === 'ai_generated' || origin.kind === 'licensed') {
    const why = origin.kind === 'ai_generated' ? 'AI generation is not a permission by itself' : 'a licensed file needs its licence';
    if (rights.termsUrl === null) problems.push(`rights.termsUrl is required: ${why}`);
    if (rights.termsCheckedAt === null) problems.push(`rights.termsCheckedAt is required: ${why}`);
    else if (Date.parse(rights.termsCheckedAt) > now.getTime()) problems.push('rights.termsCheckedAt is in the future');
  }
  if (origin.kind === 'ai_generated' && origin.tool === null) problems.push('origin.tool is required for an AI-generated track (generator, version, plan)');
  return problems;
}

/** The import refused a track: what has to be fixed in the manifest. Holds no file content. */
export class TrackRefusedError extends Error {
  override readonly name = 'TrackRefusedError';

  constructor(
    readonly externalId: string,
    readonly problems: readonly string[],
  ) {
    super(`Track "${externalId}" was refused:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`);
  }
}
