import { NowPlaying, type WorkspacePlacement } from '@riftroom/ui';
import { musicLabels } from './copy';
import { useMusicModule } from './context';
import { useNowPlaying } from './hooks';
import { MusicPage } from './MusicPage';
import type { MusicPageSlots } from './page-context';

/**
 * Props the Music surface understands. Structurally the Workspace's DockableSurfaceProps — Music
 * does not import the Workspace (rules F2 / F7); the composition root plugs one into the other.
 */
export interface MusicSurfaceProps {
  readonly placement: WorkspacePlacement;
  /** `/music/:view`; null — `/music`. */
  readonly param: string | null;
  readonly onOpenInStage: (param?: string | null) => void;
  readonly onReturnToDock?: () => void;
  /** The parts of the app shell the page places in its own frame. */
  readonly page?: MusicPageSlots;
}


function CompactNowPlaying({ onOpen }: { onOpen: () => void }) {
  const { engineId: _engineId, ...now } = useNowPlaying();
  return <NowPlaying labels={musicLabels} {...now} onOpen={onOpen} />;
}

/**
 * Music wherever the Workspace puts it: its own page in the main area (DESIGN D-17), compact Now Playing in the
 * context panel (D-15). It remounts when it moves (ADR-0006); the player, the queue, the lists and the sound settings
 * live outside React, so a move changes none of them and the sound goes on.
 */
export function MusicSurface({ placement, param, page, onOpenInStage, onReturnToDock }: MusicSurfaceProps) {
  const { player } = useMusicModule();
  return (
    <div data-playback-engine={player.engineId} className="contents">
      {placement === 'stage' && page ? <MusicPage param={param} slots={page} onOpen={onOpenInStage} onCollapse={onReturnToDock} /> : <CompactNowPlaying onOpen={() => onOpenInStage()} />}
    </div>
  );
}
