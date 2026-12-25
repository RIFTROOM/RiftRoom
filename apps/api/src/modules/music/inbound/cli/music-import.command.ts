import { readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { ImportLocalAudio, type LocalAudioImport } from '../../application/import-local-audio.service.js';
import { ImportManifestSchema, type ManifestTrack } from './import-manifest.js';

export const USAGE = `Usage:
  music:import -- <manifest.json>           check every track, then import all of them
  music:import -- --check <manifest.json>   check only; nothing is written
  music:import -- --withdraw <track id>     take a track out of the library (its permission ended)`;

/** Larger than any reasonable song; the file is read into memory. */
const MAX_FILE_BYTES = 300 * 1024 * 1024;
/** Far above what the use case accepts: only keeps a wrong path from being read whole. */
const MAX_SIDE_FILE_BYTES = 20 * 1024 * 1024;

export interface CommandIo {
  out(line: string): void;
  err(line: string): void;
  /** What a relative manifest path is relative to. */
  readonly cwd: string;
}

/** The import command of RIFTROOM's own audio library (src/music-import.ts). */
@Injectable()
export class MusicImportCommand {
  constructor(@Inject(ImportLocalAudio) private readonly importer: ImportLocalAudio) {}

  /** Returns the exit code. Every track is checked before the first one is written. */
  run(args: readonly string[], io: CommandIo): Promise<number> {
    return runMusicImport(args, this.importer, io);
  }
}

async function runMusicImport(args: readonly string[], importer: ImportLocalAudio, io: CommandIo): Promise<number> {
  const [first, second, ...rest] = args;
  if (first === '--withdraw' && second !== undefined && rest.length === 0) {
    const withdrawn = await importer.withdraw(second);
    (withdrawn ? io.out : io.err)(withdrawn ? `withdrawn: ${second}` : `There is no available track "${second}".`);
    return withdrawn ? 0 : 1;
  }
  const checkOnly = first === '--check';
  const path = checkOnly ? second : first;
  if (path === undefined || path.startsWith('-') || (checkOnly ? rest.length > 0 : second !== undefined)) {
    io.err(USAGE);
    return 2;
  }

  const manifestPath = resolve(io.cwd, path);
  const tracks = await readManifest(manifestPath, io);
  if (tracks === null) return 1;
  const directory = dirname(manifestPath);

  let refused = 0;
  for (const track of tracks) {
    const files = await readFiles(directory, track);
    const problems = Array.isArray(files) ? files : await importer.check({ externalId: track.id, rights: rightsOf(track), ...files });
    if (problems.length === 0) continue;
    refused += 1;
    io.err(`refused: ${track.id}`);
    for (const problem of problems) io.err(`  - ${problem}`);
  }
  if (refused > 0) {
    io.err(`${refused} of ${tracks.length} track(s) refused; nothing was imported.`);
    return 1;
  }
  if (checkOnly) {
    io.out(`ok: ${tracks.length} track(s) can be imported.`);
    return 0;
  }
  for (const track of tracks) {
    const files = await readFiles(directory, track);
    if (Array.isArray(files)) throw new Error(`"${track.id}" changed during the import`);
    const { outcome, durationMs, trackId } = await importer.import({
      externalId: track.id,
      title: track.title,
      artists: track.artists,
      album: track.album,
      genre: track.genre,
      rights: rightsOf(track),
      ...files,
    });
    io.out(`${outcome}: ${track.id} → ${trackId} (${(durationMs / 1000).toFixed(1)} s)`);
  }
  return 0;
}

const rightsOf = ({ origin, rights, approval }: ManifestTrack) => ({ origin, rights, approval });

async function readManifest(path: string, io: CommandIo): Promise<readonly ManifestTrack[] | null> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(path, 'utf8'));
  } catch {
    io.err('The manifest cannot be read as a JSON file.');
    return null;
  }
  const parsed = ImportManifestSchema.safeParse(json);
  if (parsed.success) return parsed.data.tracks;
  io.err('The manifest is invalid; nothing was imported:');
  for (const { path: at, message } of parsed.error.issues) io.err(`  - ${at.join('.') || 'manifest'}: ${message}`);
  return null;
}

/** The files of one track, or why they cannot be read. */
async function readFiles(directory: string, track: ManifestTrack): Promise<Pick<LocalAudioImport, 'bytes' | 'cover' | 'lyrics'> | string[]> {
  const [bytes, cover, lyrics] = await Promise.all([
    readOne(join(directory, track.file), 'audio file', MAX_FILE_BYTES),
    track.cover === null ? null : readOne(join(directory, track.cover), 'cover', MAX_SIDE_FILE_BYTES),
    track.lyrics === null ? null : readOne(join(directory, track.lyrics), 'text file', MAX_SIDE_FILE_BYTES),
  ]);
  const problems = [bytes, cover, lyrics].filter((file) => typeof file === 'string');
  if (typeof bytes === 'string' || typeof cover === 'string' || typeof lyrics === 'string') return problems;
  return { bytes, cover, lyrics: lyrics === null ? null : new TextDecoder().decode(lyrics) };
}

/** The bytes, or why there are none. */
async function readOne(path: string, what: string, maxBytes: number): Promise<Uint8Array | string> {
  const found = await stat(path).catch(() => null);
  if (!found?.isFile()) return `the ${what} does not exist`;
  if (found.size > maxBytes) return `the ${what} is larger than ${maxBytes / 1024 / 1024} MB`;
  return readFile(path);
}
