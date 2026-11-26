import { useStore } from 'zustand';
import { MusicMiniPlayer, MusicWidget } from '@riftroom/ui';
import type { DockableSurfaceProps } from '../../modules/workspace';
import { useAppDependencies } from '../providers/dependencies-context';
import { musicLabels } from './workspace-copy';

function useDemoPlayer() {
  const { workspacePreview } = useAppDependencies();
  const { player } = workspacePreview;
  const state = useStore(player);
  return {
    ...workspacePreview.nowPlaying,
    ...state,
    togglePlaying: () => player.setState((s) => ({ isPlaying: !s.isPlaying })),
    toggleLiked: () => player.setState((s) => ({ liked: !s.liked })),
  };
}

/**
 * Music as a dockable surface over demo data (until the Music module and PlaybackEngine). Play /
 * pause and "like" change interface state only — there is no audio. That state lives outside
 * React, so it survives moving the widget between Dock and Stage.
 */
export function MusicSurface({ placement, onOpenInStage, onReturnToDock }: DockableSurfaceProps) {
  const music = useDemoPlayer();
  const inStage = placement === 'stage';
  return (
    <MusicWidget
      placement={placement}
      labels={musicLabels}
      track={music.track}
      isPlaying={music.isPlaying}
      progress={music.progress}
      positionLabel={music.positionLabel}
      durationLabel={music.track.durationLabel}
      queue={music.queue}
      liked={music.liked}
      onPlayPause={music.togglePlaying}
      onToggleLike={music.toggleLiked}
      onExpand={inStage ? undefined : () => onOpenInStage()}
      onCollapse={inStage ? onReturnToDock : undefined}
    />
  );
}

/** Mobile mini player while Music is not in the Stage. */
export function MusicMini({ onOpenInStage }: { onOpenInStage: () => void }) {
  const music = useDemoPlayer();
  return (
    <MusicMiniPlayer
      label="Міні-плеєр"
      labels={musicLabels}
      track={music.track}
      isPlaying={music.isPlaying}
      progress={music.progress}
      onPlayPause={music.togglePlaying}
      onOpen={onOpenInStage}
    />
  );
}
