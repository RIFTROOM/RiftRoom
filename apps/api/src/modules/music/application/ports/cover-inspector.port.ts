export interface InspectedCover {
  /** Without the dot. */
  readonly extension: 'jpg' | 'png' | 'webp';
  readonly width: number;
  readonly height: number;
  /** Lower-case hex. */
  readonly sha256: string;
}

/** Reads what a picture really is from its bytes — never from its name or the manifest. */
export interface CoverInspector {
  /** null — not a JPEG, PNG or WebP picture. */
  inspect(bytes: Uint8Array): InspectedCover | null;
}

export const COVER_INSPECTOR = Symbol('CoverInspector');
