import { PlayerBar, PlayerScrubber, type PlayerPanel } from '@riftroom/ui';
import { currentItem, upNext } from '../domain/queue';
import { useMusicModule } from './context';
import { playerLabels } from './copy';
import { useIsPlaying, useMusic, usePlayer, usePlayerNotice, usePosition } from './hooks';
import { toItem } from './items';

/** The only part of the player that re-renders while the time goes. */
function Scrubber() {
  const { seek, ...position } = usePosition();
  return <PlayerScrubber labels={playerLabels} {...position} onSeek={seek} />;
}

/** The floating player at the bottom of every page: one more view of the tab's one player. */
export function Player({ openPanel, onOpen, onClosePanel }: { openPanel: PlayerPanel | null; onOpen: (view: string) => void; onClosePanel: () => void }) {
  const { useCases } = useMusicModule();
  const queue = useMusic((state) => state.queue);
  const track = currentItem(queue)?.track ?? null;
  const liked = useMusic((state) => track !== null && state.liked[track.id] === true);

  return (
    <PlayerBar
      labels={playerLabels}
      track={track && toItem(track)}
      isPlaying={useIsPlaying()}
      liked={liked}
      shuffled={usePlayer((state) => state.shuffled)}
      repeat={usePlayer((state) => state.repeatOne)}
      volume={usePlayer((state) => state.volume) * 100}
      hasNext={upNext(queue).length > 0}
      scrubber={<Scrubber />}
      notice={usePlayerNotice()}
      openPanel={openPanel}
      onTogglePlay={useCases.togglePlay}
      onPrevious={useCases.previous}
      onNext={useCases.next}
      onToggleLike={() => track && useCases.toggleLike(track.id)}
      onToggleShuffle={useCases.toggleShuffle}
      onToggleRepeat={useCases.toggleRepeat}
      onVolume={(volume) => useCases.setVolume(volume / 100)}
      onToggleMute={useCases.toggleMute}
      onPanel={(panel) => (panel === openPanel ? onClosePanel() : onOpen(panel))}
    />
  );
}
