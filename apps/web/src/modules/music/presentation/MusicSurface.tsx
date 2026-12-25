import { useMusicModule } from './context';
import { MusicPage } from './MusicPage';
import type { MusicPageSlots } from './page-context';

/**
 * Props the Music surface understands. Structurally the Workspace's DockableSurfaceProps — Music
 * does not import the Workspace (rules F2 / F7); the composition root plugs one into the other.
 */
export interface MusicSurfaceProps {
  /** `/music/:view`; null — `/music`. */
  readonly param: string | null;
  readonly onOpenInStage: (param?: string | null) => void;
  readonly onReturnToDock?: () => void;
  /** The parts of the app shell the page places in its own frame. */
  readonly page?: MusicPageSlots;
}

/**
 * Music in the main area: its own page (DESIGN D-17). Everywhere else Music is the player (MusicPlayer). It remounts when
 * it moves (ADR-0006); the player, the queue, the lists and the sound settings live outside React, so a move changes none
 * of them and the sound goes on.
 */
export function MusicSurface({ param, page, onOpenInStage, onReturnToDock }: MusicSurfaceProps) {
  const { player } = useMusicModule();
  if (!page) return null;
  return (
    <div data-playback-engine={player.engineId} className="contents">
      <MusicPage param={param} slots={page} onOpen={onOpenInStage} onCollapse={onReturnToDock} />
    </div>
  );
}
