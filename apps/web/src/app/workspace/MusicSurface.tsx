import { useSyncExternalStore } from 'react';
import { MusicMiniPlayer, MusicWidget } from '@riftroom/ui';
import type { DockableSurfaceProps } from '../../modules/workspace';
import { useAppDependencies } from '../providers/dependencies-context';
import { musicLabels } from './workspace-copy';

function useFakePlayback() {
  const { workspacePreview, fakePlayback } = useAppDependencies();
  const state = useSyncExternalStore(fakePlayback.subscribe, fakePlayback.getState);
  return { engine: fakePlayback, ...workspacePreview.nowPlaying, ...state };
}

/**
 * Music as a dockable surface over demo data. Play / pause, "like" and the progress belong to the
 * FakePlaybackEngine — a stand-in outside React, so moving the widget changes none of it. There is
 * no audio: play / pause is interface state only.
 */
export function MusicSurface({ placement, onOpenInStage, onReturnToDock }: DockableSurfaceProps) {
  const music = useFakePlayback();
  const inStage = placement === 'stage';
  return (
    <div data-playback-engine={music.engine.id} className="contents">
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
        onPlayPause={music.engine.togglePlaying}
        onToggleLike={music.engine.toggleLiked}
        onExpand={inStage ? undefined : () => onOpenInStage()}
        onCollapse={inStage ? onReturnToDock : undefined}
      />
    </div>
  );
}

/** Mobile mini player while Music is not in the Stage. */
export function MusicMini({ onOpenInStage }: { onOpenInStage: () => void }) {
  const music = useFakePlayback();
  return (
    <MusicMiniPlayer
      label="Міні-плеєр"
      labels={musicLabels}
      track={music.track}
      isPlaying={music.isPlaying}
      progress={music.progress}
      onPlayPause={music.engine.togglePlaying}
      onOpen={onOpenInStage}
    />
  );
}
