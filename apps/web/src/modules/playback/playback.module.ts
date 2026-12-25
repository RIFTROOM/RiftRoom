import { createLocalController } from './application/local-controller';
import { createPlaybackEngine } from './application/playback-engine';
import type { PlaybackControlPort } from './application/ports/playback-control.port';
import type { DriverFactories } from './application/ports/playback-driver.port';
import type { PlaybackResolver } from './application/ports/playback-resolver.port';
import type { SoundPort } from './application/ports/sound.port';
import type { SoundProcessor, SoundSettingsStorage } from './application/ports/sound-processor.port';
import { createSoundController, NO_SOUND_PROCESSOR } from './application/sound-controller';

export interface PlaybackModuleDeps {
  readonly resolver: PlaybackResolver;
  readonly drivers: DriverFactories;
  /** Shapes the drivers' sound; default — nothing does (the demo). */
  readonly soundProcessor?: SoundProcessor | undefined;
  /** Where the sound settings of this device live; default — nowhere. */
  readonly soundStorage?: SoundSettingsStorage | undefined;
  /** Development guard: a second live engine in the tab throws (rule F6). */
  readonly singleton?: boolean;
  /** Ids of queue entries; unique within the tab. */
  readonly createEntryId?: () => string;
}

export interface PlaybackModule {
  readonly controls: PlaybackControlPort;
  readonly sound: SoundPort;
  /** Silence, and the audio element is gone. Idempotent. */
  dispose(): void;
}

/** Factory of the Playback module — called ONCE, by the composition root, outside React (rules F3b, F6). */
export function createPlaybackModule({
  resolver,
  drivers,
  soundProcessor = NO_SOUND_PROCESSOR,
  soundStorage = { load: () => null, save: () => undefined },
  singleton,
  createEntryId = entryIds(),
}: PlaybackModuleDeps): PlaybackModule {
  const engine = createPlaybackEngine({ drivers, resolver, ...(singleton === undefined ? {} : { singleton }) });
  // The active controller. A room's controller takes its place in Stage 12.
  const controller = createLocalController(engine, createEntryId);
  return {
    controls: controller,
    sound: createSoundController(soundProcessor, soundStorage),
    dispose() {
      controller.dispose();
      engine.dispose();
    },
  };
}

function entryIds(): () => string {
  let last = 0;
  return () => {
    last += 1;
    return `entry-${last}`;
  };
}
