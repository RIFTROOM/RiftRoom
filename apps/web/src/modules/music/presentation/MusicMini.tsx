import { MusicMiniPlayer } from '@riftroom/ui';
import { miniPlayerLabel, musicLabels } from './copy';
import { useNowPlaying } from './hooks';

/** Mobile mini player while Music is not in the Stage (the Workspace decides when it shows). */
export function MusicMini({ onOpenInStage }: { readonly onOpenInStage: () => void }) {
  const { track, isPlaying, progress, onPlayPause, notice } = useNowPlaying();
  return <MusicMiniPlayer label={miniPlayerLabel} labels={musicLabels} track={track} isPlaying={isPlaying} progress={progress} onPlayPause={onPlayPause} onOpen={onOpenInStage} notice={notice} />;
}
