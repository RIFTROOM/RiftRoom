import 'reflect-metadata';
import { createHash, randomUUIDv7 } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test, type TestingModule } from '@nestjs/testing';
import { ApiErrorSchema, MUSIC_ROUTES, PlaybackDescriptorSchema, TrackListResponseSchema, TrackLyricsSchema, type TrackDto } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MusicImportCommand, MusicImportModule } from '../../src/modules/music/index.js';
import { MUSIC_ENV } from '../../src/modules/music/infrastructure/music-infrastructure.module.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
// @ts-expect-error — a plain Node script without type declarations
import { manifest, writeFixtures } from '../../tooling/music-fixtures.mjs';
import { ORIGIN, startCluster, type Cluster } from './api-cluster.js';

/*
 * Stage 8.1–8.2 on real services: the import command puts the synthesised fixtures into a real directory and a clean,
 * migrated PostgreSQL 18; the real API (AppModule, auth with Redis and Mailpit) serves catalogue, search, "liked",
 * "recently played", resolvePlayback, covers, texts and the audio bytes with HTTP Range to two different accounts.
 */
let cluster: Cluster;
let importer: TestingModule;
let directory: string;
let manifestPath: string;
let ann: { cookie: string; userId: string };
let bob: { cookie: string; userId: string };

const run = async (...args: string[]) => {
  const out: string[] = [];
  const err: string[] = [];
  const code = await importer.get(MusicImportCommand).run(args, { out: (line) => void out.push(line), err: (line) => void err.push(line), cwd: directory });
  return { code, out: out.join('\n'), err: err.join('\n') };
};

const call = (path: string, { cookie, method = 'GET', headers = {}, body }: { cookie?: string; method?: string; headers?: Record<string, string>; body?: unknown } = {}) =>
  fetch(`${cluster.apis[0]!.url}${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json', origin: ORIGIN }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const list = async (path: string, cookie = ann.cookie) => {
  const response = await call(path, { cookie });
  expect(response.status).toBe(200);
  return TrackListResponseSchema.parse(await response.json());
};
const search = (query: string, cookie = ann.cookie) => list(`${MUSIC_ROUTES.tracks}?${new URLSearchParams({ query })}`, cookie);
const titles = ({ tracks }: { tracks: readonly TrackDto[] }) => tracks.map(({ title }) => title);
const like = (id: string, liked: boolean, cookie = ann.cookie) => call(MUSIC_ROUTES.like(id), { method: 'PUT', cookie, body: { liked } });
const played = (id: string, cookie = ann.cookie) => call(MUSIC_ROUTES.played(id), { method: 'PUT', cookie, body: {} });
const lyrics = async (id: string) => TrackLyricsSchema.parse(await (await call(MUSIC_ROUTES.lyrics(id), { cookie: ann.cookie })).json());
/** Exactly this title, or else the first match: «Коротка нота» is also a part of «Друга коротка нота». */
const one = async (query: string) => {
  const { tracks } = await search(query);
  return tracks.find(({ title }) => title === query) ?? tracks[0]!;
};

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'riftroom-music-'));
  manifestPath = (await writeFixtures(join(directory, 'incoming'))) as string;
  const env = { RIFTROOM_MUSIC_STORAGE_DIR: join(directory, 'library') };
  cluster = await startCluster({ overrides: [[MUSIC_ENV, env]] });
  importer = await Test.createTestingModule({ imports: [MusicImportModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: cluster.databaseUrl })
    .overrideProvider(MUSIC_ENV)
    .useValue(env)
    .compile();
  await importer.init();
});

afterAll(async () => {
  await importer?.close();
  await cluster?.stop();
  await rm(directory, { recursive: true, force: true });
});

const signUp = async (name: string) => {
  const { email, userId } = await cluster.account(name);
  return { userId, cookie: (await cluster.signIn(email)).cookie };
};

// A test, not a hook: the helper waits for the mail with expect.poll.
it('two verified accounts sign in', async () => {
  ann = await signUp('music.ann');
  bob = await signUp('music.bob');
  expect(ann.userId).not.toBe(bob.userId);
});

describe('import of the local audio library', () => {
  it('an empty library is an empty catalogue, not an error', async () => {
    expect(await search('')).toEqual({ tracks: [], nextCursor: null });
  });

  it('--check writes nothing', async () => {
    expect(await run('--check', manifestPath)).toMatchObject({ code: 0, out: 'ok: 6 track(s) can be imported.' });
    expect(await search('')).toEqual({ tracks: [], nextCursor: null });
  });

  it('imports every track; importing again keeps the ids and adds nothing', async () => {
    const first = await run(manifestPath);
    expect(first.code).toBe(0);
    expect(first.out.split('\n')).toHaveLength(6);
    expect(first.out).toContain('created: fixture-short-one → ');
    const before = await search('');
    expect(before.tracks).toHaveLength(6);

    const again = await run(manifestPath);
    expect(again.out.match(/^updated: /gm)).toHaveLength(6);
    expect(await search('')).toEqual(before);
    const files = await readdir(join(directory, 'library'), { recursive: true });
    expect(files.filter((name) => name.endsWith('.wav'))).toHaveLength(6);
    expect(files.filter((name) => name.endsWith('.png'))).toHaveLength(5);
  });

  it('keeps the origin, the licence and the approval with the track', async () => {
    const [row] = await cluster.sql.$queryRaw<{ origin: string; license: string; rights: { rights: { basis: string } }; approved_by: string }[]>`
      SELECT origin::text, license, rights, approved_by FROM music.local_audio_tracks WHERE external_id = 'fixture-short-one'`;
    expect(row).toMatchObject({ origin: 'synthesized', license: 'LicenseRef-RIFTROOM-Test-Fixture', approved_by: 'RIFTROOM test suite' });
    expect(row!.rights.rights.basis).toContain('Not part of the product catalogue');
  });

  it('refuses the whole manifest for one AI track without terms, a wrong file or a misspelt field — nothing is written', async () => {
    const folder = join(directory, 'refused');
    await mkdir(folder);
    const [good] = manifest().tracks as Record<string, unknown>[];
    await writeFile(join(folder, 'good.wav'), await readFile(join(directory, 'incoming', 'fixture-short-one.wav')));
    await writeFile(join(folder, 'fake.mp3'), '<!doctype html>');
    const path = join(folder, 'manifest.json');
    const write = (...tracks: object[]) => writeFile(path, JSON.stringify({ version: 1, tracks }));
    const base = { ...good, id: 'new-one', file: 'good.wav', cover: null, lyrics: null };

    await write(base, { ...base, id: 'ai-one', origin: { kind: 'ai_generated', createdAt: '2026-12-01' } }, { ...base, id: 'fake', file: 'fake.mp3' }, { ...base, id: 'gone', file: 'gone.wav' });
    const refused = await run(path);
    expect(refused.code).toBe(1);
    for (const text of ['refused: ai-one', 'AI generation is not a permission', 'refused: fake', 'not a readable', 'refused: gone', 'does not exist', '3 of 4']) {
      expect(refused.err).toContain(text);
    }
    await write({ ...base, cover: 'fake.mp3' }, { ...base, id: 'no-cover', cover: 'gone.png', lyrics: 'gone.lrc' });
    const sideFiles = await run(path);
    for (const text of ['the cover is not a readable', 'the cover does not exist', 'the text file does not exist', '2 of 2']) expect(sideFiles.err).toContain(text);
    await write({ ...base, streamingAlowed: true });
    expect((await run(path)).err).toContain('streamingAlowed');
    await write({ ...base, file: '../incoming/fixture-short-one.wav' });
    expect((await run(path)).err).toContain('inside the directory');
    await write(base, base);
    expect((await run(path)).err).toContain('used twice');
    expect((await search('')).tracks).toHaveLength(6);
  });

  it('the database itself refuses a library row without a licence or with a key of other bytes', async () => {
    await expect(cluster.sql.$executeRaw`UPDATE music.local_audio_tracks SET license = '' WHERE external_id = 'fixture-short-one'`).rejects.toThrow(/local_audio_tracks_approved/);
    await expect(
      cluster.sql.$executeRaw`UPDATE music.local_audio_tracks SET storage_key = 'audio/ab/../../x.wav' WHERE external_id = 'fixture-short-one'`,
    ).rejects.toThrow(/local_audio_tracks_file/);
    await expect(
      cluster.sql.$executeRaw`UPDATE music.local_audio_tracks SET cover_key = 'covers/ab/../../x.png' WHERE external_id = 'fixture-short-one'`,
    ).rejects.toThrow(/local_audio_tracks_presentation/);
  });
});

const forged = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('catalogue and search', () => {
  it('finds by title, artist and album, in any case and word order; % is a character, not a wildcard', async () => {
    expect(titles(await search('ДРОН'))).toEqual(['Тестовий дрон']);
    expect(titles(await search('кроки широкі'))).toEqual(['Широкі кроки']);
    expect(titles(await search('sine duo'))).toHaveLength(4);
    expect(titles(await search('100%'))).toEqual(['Even Pulse 100%']);
    expect(titles(await search('%'))).toEqual(['Even Pulse 100%']);
    expect(titles(await search('_'))).toEqual([]);
    expect(titles(await search('немає такого'))).toEqual([]);
  });

  it('pages through the catalogue without gaps or repeats, also when a track before the page goes away', async () => {
    const all = titles(await search(''));
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: { tracks: TrackDto[]; nextCursor: string | null } = await list(`${MUSIC_ROUTES.tracks}?limit=2${cursor === null ? '' : `&cursor=${cursor}`}`);
      seen.push(...page.tracks.map(({ title }) => title));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen).toEqual(all);

    const { nextCursor } = await list(`${MUSIC_ROUTES.tracks}?limit=2`);
    await cluster.sql.$executeRaw`UPDATE music.local_audio_tracks SET withdrawn_at = now() WHERE title = ${all[0]}`;
    expect(titles(await list(`${MUSIC_ROUTES.tracks}?limit=2&cursor=${nextCursor}`))).toEqual(all.slice(2, 4));
    await cluster.sql.$executeRaw`UPDATE music.local_audio_tracks SET withdrawn_at = NULL WHERE title = ${all[0]}`;
  });

  it('a first search by many at once stores each track once', async () => {
    await cluster.sql.$executeRaw`DELETE FROM music.track_sources`;
    await cluster.sql.$executeRaw`DELETE FROM music.tracks`;
    const answers = await Promise.all(Array.from({ length: 12 }, () => search('')));
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    const [{ count }] = (await cluster.sql.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM music.tracks`) as [{ count: number }];
    expect(count).toBe(6);
  });

  it('every route needs a session and answers privately', async () => {
    const { id } = await one('дрон');
    for (const path of [MUSIC_ROUTES.tracks, MUSIC_ROUTES.liked, MUSIC_ROUTES.recent, MUSIC_ROUTES.playback(id), MUSIC_ROUTES.audio(id), MUSIC_ROUTES.cover(id), MUSIC_ROUTES.lyrics(id)]) {
      const response = await call(path);
      expect(response.status).toBe(401);
      expect(ApiErrorSchema.parse(await response.json()).error.code).toBe('UNAUTHENTICATED');
    }
    expect((await call(MUSIC_ROUTES.like(id), { method: 'PUT', body: { liked: true } })).status).toBe(401);
    expect((await call(MUSIC_ROUTES.played(id), { method: 'PUT', body: {} })).status).toBe(401);
    expect((await call(MUSIC_ROUTES.tracks, { cookie: ann.cookie })).headers.get('cache-control')).toBe('no-store');
  });

  it('a bad page is 400', async () => {
    for (const cursor of ['x', forged(['yesterday', 'x']), forged([new Date().toISOString(), 'not-an-id']), forged([1, 2])]) {
      expect((await call(`${MUSIC_ROUTES.liked}?cursor=${cursor}`, { cookie: ann.cookie })).status, cursor).toBe(400);
    }
    for (const query of ['limit=0', 'limit=51', 'offset=1', 'userId=1', 'cursor=', 'cursor=x', `cursor=${forged({})}`, `cursor=${forged([['local-audio', 'x']])}`]) {
      expect((await call(`${MUSIC_ROUTES.tracks}?${query}`, { cookie: ann.cookie })).status, query).toBe(400);
    }
  });
});

describe('"liked" belongs to one user', () => {
  it("one user's likes are never visible to or changed by another", async () => {
    const [drone, pulse] = [await one('дрон'), await one('pulse')];
    expect((await like(drone.id, true)).status).toBe(204);
    expect((await like(pulse.id, true)).status).toBe(204);
    expect((await like(drone.id, true)).status).toBe(204); // idempotent: keeps its place
    expect(titles(await list(MUSIC_ROUTES.liked))).toEqual(['Even Pulse 100%', 'Тестовий дрон']);
    expect((await one('дрон')).liked).toBe(true);

    expect(await list(MUSIC_ROUTES.liked, bob.cookie)).toEqual({ tracks: [], nextCursor: null });
    expect((await search('дрон', bob.cookie)).tracks[0]!.liked).toBe(false);
    expect((await like(drone.id, false, bob.cookie)).status).toBe(204);
    expect(titles(await list(MUSIC_ROUTES.liked))).toHaveLength(2);

    expect((await like(drone.id, false)).status).toBe(204);
    expect((await like(drone.id, false)).status).toBe(204);
    expect(titles(await list(MUSIC_ROUTES.liked))).toEqual(['Even Pulse 100%']);
    const rows = await cluster.sql.$queryRaw<{ user_id: string }[]>`SELECT user_id::text FROM music.likes`;
    expect(rows).toEqual([{ user_id: ann.userId }]);
  });

  it('pages through "liked"; a like removed between two pages hides nothing', async () => {
    const all = (await search('')).tracks;
    for (const { id } of all) expect((await like(id, true, bob.cookie)).status).toBe(204);
    const newestFirst = titles(await list(MUSIC_ROUTES.liked, bob.cookie));
    expect(newestFirst).toHaveLength(6);
    const first = await list(`${MUSIC_ROUTES.liked}?limit=2`, bob.cookie);
    expect(titles(first)).toEqual(newestFirst.slice(0, 2));
    await like(first.tracks[0]!.id, false, bob.cookie);
    const second = await list(`${MUSIC_ROUTES.liked}?limit=4&cursor=${first.nextCursor}`, bob.cookie);
    expect(titles(second)).toEqual(newestFirst.slice(2));
    expect(second.nextCursor).toBeNull();
    for (const { id } of all) await like(id, false, bob.cookie);
    expect(titles(await list(MUSIC_ROUTES.liked))).toEqual(['Even Pulse 100%']);
  });

  it('the database keeps likes to existing accounts and tracks, without a cascade', async () => {
    const rows = await cluster.sql.$queryRaw<{ name: string; definition: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE contype = 'f' AND connamespace = 'music'::regnamespace ORDER BY conname`;
    expect(rows).toEqual([
      { name: 'likes_track_id_fkey', definition: 'FOREIGN KEY (track_id) REFERENCES music.tracks(id) ON UPDATE CASCADE ON DELETE RESTRICT' },
      { name: 'likes_user_id_fkey', definition: 'FOREIGN KEY (user_id) REFERENCES users.users(id) ON UPDATE RESTRICT ON DELETE RESTRICT' },
      { name: 'recent_plays_track_id_fkey', definition: 'FOREIGN KEY (track_id) REFERENCES music.tracks(id) ON UPDATE CASCADE ON DELETE RESTRICT' },
      { name: 'recent_plays_user_id_fkey', definition: 'FOREIGN KEY (user_id) REFERENCES users.users(id) ON UPDATE RESTRICT ON DELETE RESTRICT' },
      { name: 'track_sources_track_id_fkey', definition: 'FOREIGN KEY (track_id) REFERENCES music.tracks(id) ON UPDATE CASCADE ON DELETE RESTRICT' },
    ]);
    const { id } = await one('pulse');
    await expect(cluster.sql.$executeRaw`INSERT INTO music.likes (user_id, track_id) VALUES (${randomUUIDv7()}::uuid, ${id}::uuid)`).rejects.toThrow(/likes_user_id_fkey/);
  });

  it('an unknown track cannot be liked; a cross-site or non-JSON request changes nothing', async () => {
    expect((await like(randomUUIDv7(), true)).status).toBe(404);
    expect((await like('not-an-id', true)).status).toBe(404);
    const { id } = await one('нота');
    expect((await call(MUSIC_ROUTES.like(id), { method: 'PUT', cookie: ann.cookie, body: { liked: true }, headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call(MUSIC_ROUTES.like(id), { method: 'PUT', cookie: ann.cookie, body: { liked: true }, headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await call(MUSIC_ROUTES.like(id), { method: 'PUT', cookie: ann.cookie, body: { liked: 'yes' } })).status).toBe(400);
    expect(titles(await list(MUSIC_ROUTES.liked))).toEqual(['Even Pulse 100%']);
  });
});

describe('"recently played" belongs to one user', () => {
  it('the last started track is first, each track once; pages have no gaps', async () => {
    const [drone, pulse, wide] = [await one('дрон'), await one('pulse'), await one('Широкі')];
    for (const { id } of [drone, pulse, wide, drone]) {
      expect((await played(id)).status).toBe(204);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(titles(await list(MUSIC_ROUTES.recent))).toEqual(['Тестовий дрон', 'Широкі кроки', 'Even Pulse 100%']);
    const first = await list(`${MUSIC_ROUTES.recent}?limit=2`);
    expect(titles(await list(`${MUSIC_ROUTES.recent}?limit=2&cursor=${first.nextCursor}`))).toEqual(['Even Pulse 100%']);
    expect(await list(MUSIC_ROUTES.recent, bob.cookie)).toEqual({ tracks: [], nextCursor: null });
  });

  it('two tabs starting the same track at once store it once; an unknown track or a stray field is refused', async () => {
    const { id } = await one('Коротка нота');
    expect((await Promise.all(Array.from({ length: 8 }, () => played(id, bob.cookie)))).map(({ status }) => status)).toEqual(Array.from({ length: 8 }, () => 204));
    expect(titles(await list(MUSIC_ROUTES.recent, bob.cookie))).toEqual(['Коротка нота']);
    expect((await played(randomUUIDv7())).status).toBe(404);
    expect((await call(MUSIC_ROUTES.played(id), { method: 'PUT', cookie: ann.cookie, body: { userId: bob.userId } })).status).toBe(400);
  });
});

describe('covers, genres and texts', () => {
  it('a cover is served as imported, may be cached under its versioned address and revalidated', async () => {
    const track = await one('дрон');
    expect(track).toMatchObject({ genre: 'Ембієнт', hasLyrics: true });
    const source = await readFile(join(directory, 'incoming', 'fixture-long-drone.png'));
    const sha256 = createHash('sha256').update(source).digest('hex');
    expect(track.coverUrl).toBe(`${MUSIC_ROUTES.cover(track.id)}?v=${sha256.slice(0, 16)}`);
    const response = await call(track.coverUrl!, { cookie: ann.cookie });
    expect(response.status).toBe(200);
    expect(Object.fromEntries(['content-type', 'cache-control', 'etag', 'x-content-type-options'].map((name) => [name, response.headers.get(name)]))).toEqual({
      'content-type': 'image/png',
      'cache-control': 'private, max-age=86400',
      etag: `"${sha256}"`,
      'x-content-type-options': 'nosniff',
    });
    expect(Buffer.from(await response.arrayBuffer()).equals(source)).toBe(true);
    expect((await call(track.coverUrl!, { cookie: ann.cookie, headers: { 'if-none-match': `"${sha256}"` } })).status).toBe(304);
  });

  it('a text comes synchronised or plain; a track without a cover or a text says so and answers 404', async () => {
    const drone = await lyrics((await one('дрон')).id);
    expect(drone.synced).toBe(true);
    expect(drone.lines[1]).toEqual({ startMs: 6000, text: 'Друга ледь помітно пливе' });
    expect(await lyrics((await one('Повільні')).id)).toMatchObject({ synced: false, lines: [{ startMs: null }, {}, { text: '' }, {}] });

    const bare = await one('Друга коротка нота');
    expect(bare).toMatchObject({ genre: null, coverUrl: null, hasLyrics: false });
    for (const path of [MUSIC_ROUTES.cover(bare.id), MUSIC_ROUTES.lyrics(bare.id), MUSIC_ROUTES.cover(randomUUIDv7()), MUSIC_ROUTES.lyrics('x')]) {
      expect((await call(path, { cookie: ann.cookie })).status, path).toBe(404);
    }
  });
});

describe('resolvePlayback and the audio with HTTP Range', () => {
  it('a descriptor leads to exactly the imported bytes', async () => {
    const track = await one('Коротка нота');
    const descriptor = PlaybackDescriptorSchema.parse(await (await call(MUSIC_ROUTES.playback(track.id), { cookie: ann.cookie })).json());
    expect(descriptor).toMatchObject({ trackId: track.id, provider: 'local-audio', media: { kind: 'stream', url: MUSIC_ROUTES.audio(track.id), mimeType: 'audio/wav' } });
    expect(descriptor.capabilities).toMatchObject({ seek: true, sync: 'precise' });

    const source = await readFile(join(directory, 'incoming', 'fixture-short-one.wav'));
    const whole = await call(MUSIC_ROUTES.audio(track.id), { cookie: ann.cookie });
    expect(whole.status).toBe(200);
    expect(Object.fromEntries(['content-type', 'accept-ranges', 'content-length', 'cache-control', 'x-content-type-options'].map((name) => [name, whole.headers.get(name)]))).toEqual({
      'content-type': 'audio/wav',
      'accept-ranges': 'bytes',
      'content-length': String(source.length),
      'cache-control': 'private, no-cache',
      'x-content-type-options': 'nosniff',
    });
    expect(Buffer.from(await whole.arrayBuffer()).equals(source)).toBe(true);
    expect(whole.headers.get('etag')).toBe(`"${createHash('sha256').update(source).digest('hex')}"`);
  });

  it('serves one range, a suffix, HEAD, If-Range and If-None-Match as the RFC says', async () => {
    const { id } = await one('Коротка нота');
    const source = await readFile(join(directory, 'incoming', 'fixture-short-one.wav'));
    const audio = (headers: Record<string, string>, method = 'GET') => call(MUSIC_ROUTES.audio(id), { cookie: ann.cookie, headers, method });

    const middle = await audio({ range: 'bytes=1000-1999' });
    expect(middle.status).toBe(206);
    expect(middle.headers.get('content-range')).toBe(`bytes 1000-1999/${source.length}`);
    expect(middle.headers.get('content-length')).toBe('1000');
    expect(Buffer.from(await middle.arrayBuffer()).equals(source.subarray(1000, 2000))).toBe(true);

    const tail = await audio({ range: 'bytes=-10' });
    expect(Buffer.from(await tail.arrayBuffer()).equals(source.subarray(-10))).toBe(true);

    const past = await audio({ range: `bytes=${source.length}-` });
    expect(past.status).toBe(416);
    expect(past.headers.get('content-range')).toBe(`bytes */${source.length}`);

    const head = await audio({}, 'HEAD');
    expect([head.status, head.headers.get('content-length'), await head.text()]).toEqual([200, String(source.length), '']);

    const etag = head.headers.get('etag')!;
    expect((await audio({ 'if-none-match': etag })).status).toBe(304);
    expect((await audio({ range: 'bytes=0-9', 'if-range': etag })).status).toBe(206);
    expect((await audio({ range: 'bytes=0-9', 'if-range': '"other"' })).status).toBe(200);
  });

  it('a listener who leaves mid-stream costs nothing: no error record, the next request works', async () => {
    const { id } = await one('дрон');
    for (let round = 0; round < 5; round += 1) {
      const abort = new AbortController();
      const response = await fetch(`${cluster.apis[0]!.url}${MUSIC_ROUTES.audio(id)}`, { headers: { cookie: ann.cookie }, signal: abort.signal });
      const reader = response.body!.getReader();
      await reader.read();
      abort.abort();
      await reader.read().catch(() => undefined);
    }
    expect((await call(MUSIC_ROUTES.audio(id), { cookie: ann.cookie, headers: { range: 'bytes=0-1' } })).status).toBe(206);
    expect(cluster.logs.filter((line) => line.includes('music.audio_stream_failed') || line.includes('http.unhandled_error'))).toEqual([]);
  });

  it('a withdrawn track is neither listed, liked, resolved nor served; it comes back only with a newer approval', async () => {
    const track = await one('pulse');
    expect(await run('--withdraw', 'fixture-even-pulse')).toMatchObject({ code: 0 });
    expect(await run('--withdraw', 'fixture-even-pulse')).toMatchObject({ code: 1 });
    expect(titles(await search('pulse'))).toEqual([]);
    expect(await list(MUSIC_ROUTES.liked)).toEqual({ tracks: [], nextCursor: null });
    expect((await call(MUSIC_ROUTES.playback(track.id), { cookie: ann.cookie })).status).toBe(404);
    expect((await call(MUSIC_ROUTES.audio(track.id), { cookie: ann.cookie })).status).toBe(404);
    expect((await call(MUSIC_ROUTES.cover(track.id), { cookie: ann.cookie })).status).toBe(404);
    expect(titles(await list(MUSIC_ROUTES.recent))).not.toContain('Even Pulse 100%');

    const again = await run(manifestPath);
    expect(again.code).toBe(1);
    expect(again.err).toContain('needs a newer approval');

    const renewed = manifest() as { tracks: { id: string; approval: { approvedAt: string } }[] };
    renewed.tracks = renewed.tracks.filter(({ id }) => id === 'fixture-even-pulse');
    await new Promise((resolve) => setTimeout(resolve, 20));
    renewed.tracks[0]!.approval.approvedAt = new Date().toISOString();
    const path = join(directory, 'incoming', 'renewed.json');
    await writeFile(path, JSON.stringify(renewed));
    expect(await run(path)).toMatchObject({ code: 0 });
    expect(await one('pulse')).toEqual(track); // the same id and the like, as before
  });

  it('a file that is gone or damaged is 404, not a broken stream; importing again repairs it', async () => {
    const track = await one('Друга коротка нота');
    const files = (await readdir(join(directory, 'library'), { recursive: true })).filter((name) => name.endsWith('.wav'));
    const hash = createHash('sha256').update(await readFile(join(directory, 'incoming', 'fixture-short-two.wav'))).digest('hex');
    const file = join(directory, 'library', files.find((name) => name.includes(hash))!);
    await writeFile(file, 'cut');
    expect((await call(MUSIC_ROUTES.audio(track.id), { cookie: ann.cookie })).status).toBe(404);
    await rm(file);
    expect((await call(MUSIC_ROUTES.audio(track.id), { cookie: ann.cookie })).status).toBe(404);
    expect(await run(manifestPath)).toMatchObject({ code: 0 });
    expect((await call(MUSIC_ROUTES.audio(track.id), { cookie: ann.cookie })).status).toBe(200);
  });

  it('no log line holds a cookie, a token or a query', () => {
    const log = cluster.logs.join('\n');
    for (const secret of cluster.secrets) expect(log).not.toContain(secret);
    expect(log).not.toContain('query=');
    expect(log).toContain('/api/music/tracks/:trackId/audio');
  });
});
