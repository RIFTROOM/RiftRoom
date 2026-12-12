import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { MusicImportCommand, MusicImportModule } from './modules/music/index.js';
import { ApiConfigError } from './platform/config/api-config.js';

/*
 * `npm run music:import` — puts approved audio files into RIFTROOM's own library (Stage 8.1,
 * docs/implementation/PLAYBACK_MUSIC.md §4). Needs DATABASE_URL and RIFTROOM_MUSIC_STORAGE_DIR; no HTTP server, Redis
 * or mail is started. Prints track ids and problems of the manifest only — never a connection string.
 */
async function main(): Promise<number> {
  if (!process.env.RIFTROOM_MUSIC_STORAGE_DIR?.trim()) {
    throw new ApiConfigError([{ key: 'RIFTROOM_MUSIC_STORAGE_DIR', requirement: 'is required for the import' }]);
  }
  const context = await NestFactory.createApplicationContext(MusicImportModule, { logger: false, abortOnError: false });
  try {
    return await context.get(MusicImportCommand).run(process.argv.slice(2), {
      out: (line) => void process.stdout.write(`${line}\n`),
      err: (line) => void process.stderr.write(`${line}\n`),
      // npm runs a workspace script in the workspace: a relative path means the directory the user is in.
      cwd: process.env.INIT_CWD ?? process.cwd(),
    });
  } finally {
    await context.close();
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  // Our own configuration errors name keys only; anything else may carry a connection URL and is not printed.
  process.stderr.write(error instanceof ApiConfigError ? `${error.message}\n` : 'The import failed (is the database reachable and migrated?).\n');
  process.exitCode = 1;
}
