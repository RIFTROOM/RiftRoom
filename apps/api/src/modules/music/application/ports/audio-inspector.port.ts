export interface InspectedAudio {
  readonly mimeType: string;
  /** Without the dot. */
  readonly extension: string;
  readonly durationMs: number;
  /** Lower-case hex. */
  readonly sha256: string;
}

/** Reads what a file really is from its bytes — never from its name or the manifest. */
export interface AudioInspector {
  /** null — not an audio format RIFTROOM plays, or a broken file. */
  inspect(bytes: Uint8Array): InspectedAudio | null;
}

export const AUDIO_INSPECTOR = Symbol('AudioInspector');
