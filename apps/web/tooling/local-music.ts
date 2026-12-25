import { createHash } from 'node:crypto';
import { createReadStream, type Dirent } from 'node:fs';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import type { Plugin } from 'vite';

/*
 * The local music library of the demo (docs/implementation/LOCAL_MUSIC.md): songs from a folder of this computer, served by
 * the Vite dev and preview servers only. Nothing of it reaches the repository or a build — a build has no music of its own.
 *
 *   Song.m4a        the track; its name is the title
 *   Song.jpg        the cover (also .png, .webp, .avif, .svg)
 *   Song.lrc        the text, synchronised or plain (also .txt)
 *   library.json    optional: { "artist": "…", "tracks": { "Song": { "title", "artists", "album", "genre" } } };
 *                   the songs it names come first, in its order
 */
const AUDIO: Readonly<Record<string, string>> = { '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav' };
const COVER: Readonly<Record<string, string>> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml' };
const TEXT = ['.lrc', '.txt'];
const ROUTE = '/local-music';
const UNKNOWN_ARTIST = 'Невідомий виконавець';

interface Details {
  readonly title?: string;
  readonly artists?: readonly string[];
  readonly album?: string;
  readonly genre?: string;
}

/** What the page gets (modules/music/infrastructure/demo/local-music-source.ts reads it). */
export interface LocalSong extends Required<Pick<Details, 'title' | 'artists'>>, Pick<Details, 'album' | 'genre'> {
  readonly id: string;
  /** null — the format does not say; the player measures it. */
  readonly durationMs: number | null;
  readonly audioUrl: string;
  readonly mimeType: string;
  readonly coverUrl: string | null;
  readonly lyrics: string | null;
}

interface Entry {
  readonly song: LocalSong;
  readonly audio: string;
  readonly cover: string | null;
}

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** Only what the folder itself holds, by name: a request names a song by its id, never by a path. */
export async function readLocalMusic(directory: string): Promise<ReadonlyMap<string, Entry>> {
  let files: Dirent[];
  try {
    files = await readdir(directory, { withFileTypes: true });
  } catch {
    return new Map();
  }
  const names = files.filter((file) => file.isFile()).map(({ name }) => name);
  const beside = (base: string, extensions: readonly string[]) => names.find((name) => extensions.includes(extname(name).toLowerCase()) && name.slice(0, -extname(name).length) === base) ?? null;
  const { artist, tracks = {} } = names.includes('library.json') ? (JSON.parse(await readFile(join(directory, 'library.json'), 'utf8')) as { artist?: string; tracks?: Record<string, Details> }) : {};
  const order = Object.keys(tracks);
  const place = (name: string) => {
    const at = order.indexOf(name.slice(0, -extname(name).length).normalize('NFC'));
    return at === -1 ? order.length : at;
  };
  const audio = names.filter((name) => extname(name).toLowerCase() in AUDIO).toSorted((a, b) => place(a) - place(b) || a.localeCompare(b, 'uk'));
  const entries = await Promise.all(
    audio.map(async (name): Promise<[string, Entry]> => {
      const extension = extname(name).toLowerCase();
      const base = name.slice(0, -extension.length);
      const details = tracks[base.normalize('NFC')] ?? tracks[base] ?? {};
      const cover = beside(base, Object.keys(COVER));
      const lyrics = beside(base, TEXT);
      const id = hash(base.normalize('NFC'));
      const path = join(directory, name);
      const version = async (file: string) => hash(String((await stat(join(directory, file))).mtimeMs));
      const song: LocalSong = {
        id,
        title: details.title ?? base,
        artists: details.artists ?? [artist ?? UNKNOWN_ARTIST],
        ...(details.album && { album: details.album }),
        ...(details.genre && { genre: details.genre }),
        durationMs: extension === '.m4a' ? await mp4Duration(path) : extension === '.wav' ? await wavDuration(path) : null,
        audioUrl: `${ROUTE}/${id}/audio?v=${await version(name)}`,
        mimeType: AUDIO[extension]!,
        coverUrl: cover && `${ROUTE}/${id}/cover?v=${await version(cover)}`,
        lyrics: lyrics && (await readFile(join(directory, lyrics), 'utf8')),
      };
      return [id, { song, audio: path, cover: cover && join(directory, cover) }];
    }),
  );
  return new Map(entries);
}

/** `moov/mvhd` of an MP4 file; `moov` may be at its end, so only the headers of the boxes are read. */
async function mp4Duration(path: string): Promise<number | null> {
  const file = await open(path);
  try {
    const header = Buffer.alloc(16);
    const box = async (at: number) => {
      const { bytesRead } = await file.read(header, 0, 16, at);
      if (bytesRead < 8) return null;
      const size = header.readUInt32BE(0) === 1 ? Number(header.readBigUInt64BE(8)) : header.readUInt32BE(0);
      return size < 8 ? null : { size, type: header.toString('latin1', 4, 8) };
    };
    for (let at = 0, found = await box(at); found; at += found.size, found = await box(at)) {
      if (found.type !== 'moov') continue;
      if ((await box(at + 8))?.type !== 'mvhd') return null;
      const { buffer } = await file.read(Buffer.alloc(32), 0, 32, at + 16);
      const long = buffer[0] === 1;
      const scale = buffer.readUInt32BE(long ? 20 : 12);
      const duration = long ? Number(buffer.readBigUInt64BE(24)) : buffer.readUInt32BE(16);
      return scale > 0 && duration > 0 ? Math.round((duration / scale) * 1000) : null;
    }
    return null;
  } finally {
    await file.close();
  }
}

/** A plain WAV file: 44 bytes of header, then the samples. */
async function wavDuration(path: string): Promise<number | null> {
  const file = await open(path);
  try {
    const { buffer } = await file.read(Buffer.alloc(44), 0, 44, 0);
    const perSecond = buffer.readUInt32LE(28);
    return buffer.toString('latin1', 36, 40) === 'data' && perSecond > 0 ? Math.round((buffer.readUInt32LE(40) / perSecond) * 1000) : null;
  } finally {
    await file.close();
  }
}

/** `bytes=a-b`, `a-`, `-n`; null — not a range of this file. */
export function parseRange(range: string, size: number): { readonly start: number; readonly end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (match[1] === '' && match[2] === '')) return null;
  const start = match[1] === '' ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] === '' || match[2] === '' ? size - 1 : Math.min(size - 1, Number(match[2]));
  return start <= end && start < size ? { start, end } : null;
}

async function send(request: IncomingMessage, response: ServerResponse, path: string, type: string): Promise<void> {
  const { size } = await stat(path);
  response.setHeader('Content-Type', type);
  response.setHeader('Accept-Ranges', 'bytes');
  response.setHeader('Cache-Control', 'no-cache');
  const range = request.headers.range === undefined ? { start: 0, end: size - 1 } : parseRange(request.headers.range, size);
  if (!range) {
    response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    return;
  }
  response.setHeader('Content-Length', range.end - range.start + 1);
  if (request.headers.range !== undefined) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  response.writeHead(request.headers.range === undefined ? 200 : 206);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(path, range);
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
}

export function localMusic(directory: string): Plugin {
  // The folder is read again for every list: a song added to it is there after a reload of the page.
  let library = readLocalMusic(directory);
  const serve = async (request: IncomingMessage, response: ServerResponse) => {
    const [, id = '', part] = new URL(request.url ?? '/', 'http://local').pathname.split('/');
    if (id === 'library.json') {
      library = readLocalMusic(directory);
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ songs: [...(await library).values()].map(({ song }) => song) }));
      return;
    }
    const entry = (await library).get(id);
    if (entry && part === 'audio') return send(request, response, entry.audio, entry.song.mimeType);
    if (entry?.cover && part === 'cover') return send(request, response, entry.cover, COVER[extname(entry.cover).toLowerCase()]!);
    response.writeHead(404).end();
  };
  const middleware = (request: IncomingMessage, response: ServerResponse, next: (error: unknown) => void) => void serve(request, response).catch(next);
  return {
    name: 'riftroom:local-music',
    configureServer: (server) => void server.middlewares.use(ROUTE, middleware),
    configurePreviewServer: (server) => void server.middlewares.use(ROUTE, middleware),
  };
}
