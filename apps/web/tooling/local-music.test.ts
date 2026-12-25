import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localMusic, parseRange, readLocalMusic, type LocalSong } from './local-music';

/** Half a second of silence: 8-bit mono at 8 kHz. */
function wav(): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'latin1');
  header.write('WAVEfmt ', 8, 'latin1');
  header.writeUInt32LE(8_000, 28);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(4_000, 40);
  return Buffer.concat([header, Buffer.alloc(4_000, 128)]);
}

const box = (type: string, body: Buffer) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};

/** Only what tells the length: `ftyp`, sound, and `moov` at the end. */
function m4a(): Buffer {
  const movie = Buffer.alloc(100);
  movie.writeUInt32BE(1_000, 12);
  movie.writeUInt32BE(161_120, 16);
  return Buffer.concat([box('ftyp', Buffer.alloc(20)), box('mdat', Buffer.alloc(300)), box('moov', box('mvhd', movie))]);
}

let directory: string;
let server: Server;
let origin: string;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'riftroom-music-'));
  await writeFile(join(directory, 'Нота.wav'), wav());
  await writeFile(join(directory, 'Нота.jpg'), 'picture');
  await writeFile(join(directory, 'Нота.lrc'), '[00:01.00]Раз');
  await writeFile(join(directory, 'Behind the Screen.m4a'), m4a());
  await writeFile(join(directory, 'А без опису.mp3'), 'sound');
  await writeFile(join(directory, 'library.json'), JSON.stringify({ artist: 'Suno', tracks: { Нота: { artists: ['Хтось'], genre: 'Тест' } } }));
  await writeFile(join(directory, 'secret.txt'), 'not a song');
  // The middleware as Vite mounts it: the prefix is taken off the address.
  let handler: Parameters<ViteDevServer['middlewares']['use']>[1] | undefined;
  const plugin = localMusic(directory);
  (plugin.configureServer as (vite: unknown) => void)({ middlewares: { use: (_route: string, middleware: typeof handler) => (handler = middleware) } });
  server = createServer((request, response) => {
    request.url = request.url!.replace('/local-music', '');
    (handler as unknown as (...all: unknown[]) => void)(request, response, () => response.writeHead(500).end());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await rm(directory, { recursive: true, force: true });
});

const songs = async () => ((await (await fetch(`${origin}/local-music/library.json`)).json()) as { songs: LocalSong[] }).songs;

describe('the local music folder', () => {
  it('a song is a file with its name; the picture, the text and the details are beside it', async () => {
    // The described ones first, then by name.
    const [note, other, screen] = await songs();
    expect(other).toMatchObject({ title: 'А без опису', artists: ['Suno'], durationMs: null });
    expect(screen).toMatchObject({ title: 'Behind the Screen', artists: ['Suno'], durationMs: 161_120, mimeType: 'audio/mp4', coverUrl: null, lyrics: null });
    expect(note).toMatchObject({ title: 'Нота', artists: ['Хтось'], genre: 'Тест', durationMs: 500, mimeType: 'audio/wav', lyrics: '[00:01.00]Раз' });
    expect(await (await fetch(`${origin}${note!.coverUrl}`)).text()).toBe('picture');
  });

  it('gives parts of a file, as seeking asks for them', async () => {
    const url = `${origin}${(await songs())[0]!.audioUrl}`;
    const whole = await fetch(url);
    expect([whole.status, whole.headers.get('accept-ranges'), (await whole.arrayBuffer()).byteLength]).toEqual([200, 'bytes', 4_044]);
    const part = await fetch(url, { headers: { Range: 'bytes=40-43' } });
    expect([part.status, part.headers.get('content-range'), (await part.arrayBuffer()).byteLength]).toEqual([206, 'bytes 40-43/4044', 4]);
    expect((await fetch(url, { headers: { Range: 'bytes=9000-' } })).status).toBe(416);
  });

  it('gives nothing else of the folder or outside it', async () => {
    const song = (await songs()).at(-1);
    for (const path of ['secret.txt', 'secret.txt/audio', '..%2F..%2Fpackage.json/audio', `${song!.id}/cover`, `${song!.id}/lyrics`, song!.id]) {
      expect((await fetch(`${origin}/local-music/${path}`)).status, path).toBe(404);
    }
  });

  it('without the folder there is no music', async () => {
    expect((await readLocalMusic(join(directory, 'nothing'))).size).toBe(0);
  });

  it('ranges: from–to, from, the last n; anything else is not a range', () => {
    expect([parseRange('bytes=0-9', 100), parseRange('bytes=90-', 100), parseRange('bytes=-10', 100), parseRange('bytes=90-900', 100)]).toEqual([{ start: 0, end: 9 }, { start: 90, end: 99 }, { start: 90, end: 99 }, { start: 90, end: 99 }]);
    for (const bad of ['bytes=-', 'bytes=100-', 'bytes=9-1', 'bytes=0-1,5-6', 'items=0-1']) expect(parseRange(bad, 100), bad).toBeNull();
  });
});
