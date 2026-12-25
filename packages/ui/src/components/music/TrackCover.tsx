import { useState, type CSSProperties } from 'react';
import { cn } from '../../lib/utils';

/** Presentation DTO: display-ready strings, no transport contracts. */
export interface MusicTrackItem {
  id: string;
  title: string;
  artist: string;
  genre?: string;
  coverUrl?: string;
  durationLabel: string;
  /** The credit line the licence asks to show with the track. */
  attribution?: string;
}

/** Quiet deterministic placeholder artwork, neutral (D-15) — only when there is no cover image. */
function coverStyle(seed: string): CSSProperties {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const x = 30 + (Math.abs(hash >> 3) % 50);
  const light = 0.42 + (Math.abs(hash) % 14) / 100;
  return {
    background: `radial-gradient(120% 75% at ${x}% 30%, oklch(${light} 0 0 / 0.5), transparent 62%), radial-gradient(90% 60% at ${100 - x}% 95%, oklch(0.3 0 0 / 0.7), transparent 70%), var(--surface-2)`,
  };
}

/** The cover, or a quiet picture instead of one that is missing or could not be loaded. `eager` — it is the main thing on the screen. */
export function TrackCover({ track, eager = false, className }: { track: Pick<MusicTrackItem, 'id' | 'coverUrl'> | null; eager?: boolean; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <div className={cn('relative shrink-0 overflow-hidden rounded-xl bg-surface-2', className)}>
      {track?.coverUrl && track.coverUrl !== broken ? (
        <img src={track.coverUrl} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(track.coverUrl ?? null)} className="size-full object-cover" />
      ) : (
        <div aria-hidden="true" className="size-full" style={track ? coverStyle(track.id) : undefined} />
      )}
    </div>
  );
}
