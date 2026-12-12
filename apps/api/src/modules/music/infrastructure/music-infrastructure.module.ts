import { Module } from '@nestjs/common';
import { loadMusicConfig, type MusicConfig } from '../../../platform/config/music-config.js';
import { UnitOfWorkModule } from '../../../platform/database/unit-of-work.module.js';
import { RuntimeModule } from '../../../platform/runtime/runtime.module.js';
import { AUDIO_INSPECTOR, type AudioInspector } from '../application/ports/audio-inspector.port.js';
import { AUDIO_STORAGE, type AudioStorage } from '../application/ports/audio-storage.port.js';
import { LIKE_REPOSITORY, type LikeRepository } from '../application/ports/like-repository.port.js';
import { LOCAL_AUDIO_LIBRARY, type LocalAudioLibrary } from '../application/ports/local-audio-library.port.js';
import { MUSIC_PROVIDERS, type MusicProvider } from '../application/ports/music-provider.port.js';
import { TRACK_REPOSITORY, type TrackRepository } from '../application/ports/track-repository.port.js';
import { PrismaLikeRepository } from './persistence/prisma-like.repository.js';
import { PrismaLocalAudioLibrary } from './persistence/prisma-local-audio-library.js';
import { PrismaTrackRepository } from './persistence/prisma-track.repository.js';
import { LocalAudioProvider } from './providers/local-audio.provider.js';
import { AudioFileInspector } from './storage/audio-file-inspector.js';
import { FileSystemAudioStorage } from './storage/file-system-audio-storage.js';
import { NoAudioStorage } from './storage/no-audio-storage.js';

/** The environment the music module reads (`process.env`; replaced in tests). */
export const MUSIC_ENV = Symbol('MUSIC_ENV');
const MUSIC_CONFIG = Symbol('MusicConfig');

/**
 * The adapters of `music`: PostgreSQL (activated here, rule B5), the audio storage and the active providers. Which
 * providers are active follows from the configuration: `local-audio` only with RIFTROOM_MUSIC_STORAGE_DIR.
 */
@Module({
  imports: [UnitOfWorkModule, RuntimeModule],
  providers: [
    { provide: MUSIC_ENV, useValue: process.env },
    { provide: MUSIC_CONFIG, inject: [MUSIC_ENV], useFactory: (env: Readonly<Record<string, string | undefined>>): MusicConfig => loadMusicConfig(env) },
    PrismaTrackRepository,
    PrismaLikeRepository,
    PrismaLocalAudioLibrary,
    LocalAudioProvider,
    { provide: TRACK_REPOSITORY, inject: [PrismaTrackRepository], useFactory: (adapter: PrismaTrackRepository): TrackRepository => adapter },
    { provide: LIKE_REPOSITORY, inject: [PrismaLikeRepository], useFactory: (adapter: PrismaLikeRepository): LikeRepository => adapter },
    { provide: LOCAL_AUDIO_LIBRARY, inject: [PrismaLocalAudioLibrary], useFactory: (adapter: PrismaLocalAudioLibrary): LocalAudioLibrary => adapter },
    { provide: AUDIO_INSPECTOR, useFactory: (): AudioInspector => new AudioFileInspector() },
    {
      provide: AUDIO_STORAGE,
      inject: [MUSIC_CONFIG],
      useFactory: ({ storageDir }: MusicConfig): AudioStorage => (storageDir === null ? new NoAudioStorage() : new FileSystemAudioStorage(storageDir)),
    },
    {
      provide: MUSIC_PROVIDERS,
      inject: [MUSIC_CONFIG, LocalAudioProvider],
      useFactory: ({ storageDir }: MusicConfig, localAudio: LocalAudioProvider): readonly MusicProvider[] => (storageDir === null ? [] : [localAudio]),
    },
  ],
  exports: [UnitOfWorkModule, RuntimeModule, TRACK_REPOSITORY, LIKE_REPOSITORY, LOCAL_AUDIO_LIBRARY, AUDIO_INSPECTOR, AUDIO_STORAGE, MUSIC_PROVIDERS],
})
export class MusicInfrastructureModule {}
