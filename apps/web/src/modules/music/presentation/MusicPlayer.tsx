import { useMusicModule } from './context';
import { Note } from './Note';
import { Player } from './Player';

/** The player on every page but Music, which places the same one itself: its buttons open the views of the Music page. */
export function MusicPlayer({ onOpenInStage }: { readonly onOpenInStage: (param?: string | null) => void }) {
  const { player } = useMusicModule();
  return (
    <div data-playback-engine={player.engineId} className="contents">
      <Player openPanel={null} onOpen={onOpenInStage} onClosePanel={() => undefined} />
      <Note />
    </div>
  );
}
