import { MusicPage, NowPlaying, type WorkspacePlacement } from '@riftroom/ui';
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
 * Music wherever the Workspace puts it: the Music page in the main area, compact Now Playing in the
 * context panel (D-15, redesign 3/3). It remounts when it moves (ADR-0006); play / pause lives in the
 * playback session, the queue and "liked" in the Music store — all outside React, so a move changes
 * none of it. Previous / next / seek are not use cases yet: shown as "незабаром". Nothing is audible.
 */
export function MusicSurface({ placement, onOpenInStage, onReturnToDock }: MusicSurfaceProps) {
  const music = useNowPlaying();
  return (
    <div data-playback-engine={music.playbackSessionId} className="contents">
      {placement === 'stage' ? (
        <MusicPage
          labels={musicLabels}
          track={music.track}
          isPlaying={music.isPlaying}
          progress={music.progress}
          positionLabel={music.positionLabel}
          durationLabel={music.durationLabel}
          liked={music.liked}
          queue={music.queue}
          likedTracks={music.likedTracks}
          onPlayPause={music.togglePlayback}
          onToggleLike={music.toggleLike}
          onCollapse={onReturnToDock}
        />
      ) : (
        <NowPlaying
          labels={musicLabels}
          track={music.track}
          isPlaying={music.isPlaying}
          progress={music.progress}
          positionLabel={music.positionLabel}
          durationLabel={music.durationLabel}
          liked={music.liked}
          onPlayPause={music.togglePlayback}
          onToggleLike={music.toggleLike}
          onOpen={() => onOpenInStage()}
        />
      )}
    </div>
  );
}
