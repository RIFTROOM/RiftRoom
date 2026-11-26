import { MusicWidget, type WorkspacePlacement } from '@riftroom/ui';
import { musicLabels } from './copy';
import { useNowPlaying } from './now-playing';

/**
 * Props the Music surface understands. Structurally the Workspace's DockableSurfaceProps — Music
 * does not import the Workspace (rules F2 / F7); the composition root plugs one into the other.
 */
export interface MusicSurfaceProps {
  readonly placement: WorkspacePlacement;
  /** Route parameter — `/music` has none. */
  readonly param: string | null;
  readonly onOpenInStage: (param?: string | null) => void;
  readonly onReturnToDock?: () => void;
}

/**
 * Music wherever the Workspace puts it (all three placements). It remounts when it moves (ADR-0006);
 * play / pause lives in the playback session, the queue and "liked" in the Music store — all outside
 * React, so a move changes none of it. Demo session: nothing is audible.
 */
export function MusicSurface({ placement, onOpenInStage, onReturnToDock }: MusicSurfaceProps) {
  const music = useNowPlaying();
  const inStage = placement === 'stage';
  return (
    <div data-playback-engine={music.playbackSessionId} className="contents">
      <MusicWidget
        placement={placement}
        labels={musicLabels}
        track={music.track}
        isPlaying={music.isPlaying}
        progress={music.progress}
        positionLabel={music.positionLabel}
        durationLabel={music.durationLabel}
        queue={music.queue}
        liked={music.liked}
        onPlayPause={music.togglePlayback}
        onToggleLike={music.toggleLike}
        onExpand={inStage ? undefined : () => onOpenInStage()}
        onCollapse={inStage ? onReturnToDock : undefined}
      />
    </div>
  );
}
