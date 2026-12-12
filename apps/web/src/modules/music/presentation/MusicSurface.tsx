import { MusicPage, NowPlaying, type WorkspacePlacement } from '@riftroom/ui';
import { musicLabels, playerCopy, playerLabels } from './copy';
import { useMusicModule } from './context';
import { useNowPlaying, usePagePlayer } from './now-playing';

/** The demo's hint also speaks of rooms, which do not exist yet. */
const realLabels = { ...musicLabels, nothingPlayingHint: playerCopy.nothingPlayingHint };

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
 * none of it. In the demo previous / next / seek are shown as "незабаром" and nothing is audible; with the real player
 * (Stage 8) the same views drive the one PlaybackEngine of the tab.
 */
export function MusicSurface({ placement, onOpenInStage, onReturnToDock }: MusicSurfaceProps) {
  const music = useNowPlaying();
  const pagePlayer = usePagePlayer(music);
  const { player } = useMusicModule();
  const labels = player ? realLabels : musicLabels;
  return (
    <div data-playback-engine={music.playbackSessionId} className="contents">
      {placement === 'stage' ? (
        <MusicPage
          labels={labels}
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
          {...(player && {
            onPrevious: player.previous,
            ...(music.hasNext && { onNext: player.next }),
            ...(!music.loading && { onSeek: player.seekTo }),
            ...(music.starting && { statusLabel: playerLabels.loading }),
          })}
          notice={music.notice}
          player={pagePlayer}
        />
      ) : (
        <NowPlaying
          labels={labels}
          track={music.track}
          isPlaying={music.isPlaying}
          progress={music.progress}
          positionLabel={music.positionLabel}
          durationLabel={music.durationLabel}
          liked={music.liked}
          onPlayPause={music.togglePlayback}
          onToggleLike={music.toggleLike}
          onOpen={() => onOpenInStage()}
          notice={music.notice}
        />
      )}
    </div>
  );
}
