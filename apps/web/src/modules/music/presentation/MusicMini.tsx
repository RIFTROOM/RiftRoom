import { MusicMiniPlayer } from '@riftroom/ui';
import { miniPlayerLabel, musicLabels } from './copy';
import { useNowPlaying } from './now-playing';

/** Mobile mini player while Music is not in the Stage (the Workspace decides when it shows). */
export function MusicMini({ onOpenInStage }: { readonly onOpenInStage: () => void }) {
  const music = useNowPlaying();
  return (
    <MusicMiniPlayer
      label={miniPlayerLabel}
      labels={musicLabels}
      track={music.track}
      isPlaying={music.isPlaying}
      progress={music.progress}
      onPlayPause={music.togglePlayback}
      onOpen={onOpenInStage}
      notice={music.notice}
    />
  );
}
