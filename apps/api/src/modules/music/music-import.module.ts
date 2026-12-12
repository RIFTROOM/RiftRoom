import { Module } from '@nestjs/common';
import { ImportLocalAudio } from './application/import-local-audio.service.js';
import { MusicImportCommand } from './inbound/cli/music-import.command.js';
import { MusicInfrastructureModule } from './infrastructure/music-infrastructure.module.js';

/** The composition root of the import command (src/music-import.ts): PostgreSQL and the audio storage, no HTTP, no Redis. */
@Module({
  imports: [MusicInfrastructureModule],
  providers: [ImportLocalAudio, MusicImportCommand],
})
export class MusicImportModule {}
