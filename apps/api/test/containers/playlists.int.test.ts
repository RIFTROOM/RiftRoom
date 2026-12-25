import 'reflect-metadata';
import { randomUUIDv7 } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { MUSIC_ROUTES, PLAYLIST_ROUTES, PlaylistDetailsResponseSchema, PlaylistListResponseSchema, PlaylistSummarySchema, TrackListResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MusicImportCommand, MusicImportModule } from '../../src/modules/music/index.js';
import { MUSIC_ENV } from '../../src/modules/music/infrastructure/music-infrastructure.module.js';
import { DATABASE_ENV } from '../../src/platform/database/prisma.service.js';
// @ts-expect-error — a plain Node script without type declarations
import { writeFixtures } from '../../tooling/music-fixtures.mjs';
import { ORIGIN, startCluster, type Cluster } from './api-cluster.js';

/*
 * Playlists on real services: the real API over a clean, migrated PostgreSQL 18, with the synthesised fixtures as the
 * catalogue and two accounts.
 */
let cluster: Cluster;
let directory: string;
let ann: string;
let bob: string;
const tracks = new Map<string, string>();

const call = (method: string, path: string, cookie: string | null, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(`${cluster.apis[0]!.url}${path}`, {
    method,
    headers: { ...(cookie === null ? {} : { cookie }), origin: ORIGIN, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const create = async (title: string, cookie = ann) => PlaylistSummarySchema.parse(await (await call('POST', PLAYLIST_ROUTES.list, cookie, { title })).json()).id;
const list = async (query = '', cookie = ann) => PlaylistListResponseSchema.parse(await (await call('GET', `${PLAYLIST_ROUTES.list}${query}`, cookie)).json()).playlists;
const details = async (id: string, cookie = ann) => PlaylistDetailsResponseSchema.parse(await (await call('GET', PLAYLIST_ROUTES.playlist(id), cookie)).json());
const titlesOf = async (id: string) => (await details(id)).tracks.map(({ title }) => title);
const include = (id: string, title: string, included = true, cookie = ann) => call('PUT', PLAYLIST_ROUTES.track(id, tracks.get(title)!), cookie, { included });
const move = (id: string, title: string, before: string | null, cookie = ann) =>
  call('PUT', PLAYLIST_ROUTES.position(id, tracks.get(title)!), cookie, { before: before === null ? null : tracks.get(before)! });

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'riftroom-playlists-'));
  const env = { RIFTROOM_MUSIC_STORAGE_DIR: join(directory, 'library') };
  cluster = await startCluster({ instances: 1, overrides: [[MUSIC_ENV, env]] });
  const importer = await Test.createTestingModule({ imports: [MusicImportModule] })
    .overrideProvider(DATABASE_ENV)
    .useValue({ DATABASE_URL: cluster.databaseUrl })
    .overrideProvider(MUSIC_ENV)
    .useValue(env)
    .compile();
  await importer.init();
  const quiet = { out: () => undefined, err: () => undefined, cwd: directory };
  expect(await importer.get(MusicImportCommand).run([(await writeFixtures(join(directory, 'incoming'))) as string], quiet)).toBe(0);
  await importer.close();
});

afterAll(async () => {
  await cluster?.stop();
  await rm(directory, { recursive: true, force: true });
});

const signUp = async (name: string) => (await cluster.signIn((await cluster.account(name)).email)).cookie;

// A test, not a hook: the helper waits for the mail with expect.poll.
it('two verified accounts sign in', async () => {
  ann = await signUp('lists.ann');
  bob = await signUp('lists.bob');
  const { tracks: all } = TrackListResponseSchema.parse(await (await call('GET', MUSIC_ROUTES.tracks, ann)).json());
  for (const { id, title } of all) tracks.set(title, id);
  expect(tracks.size).toBe(6);
});

describe("a listener's own playlists", () => {
  it('creates, fills, reorders, renames and removes', async () => {
    const id = await create('  Вечір   вдома ');
    for (const title of ['Тестовий дрон', 'Широкі кроки', 'Even Pulse 100%', 'Широкі кроки']) expect((await include(id, title)).status).toBe(204);
    expect(await titlesOf(id)).toEqual(['Тестовий дрон', 'Широкі кроки', 'Even Pulse 100%']);
    expect((await move(id, 'Even Pulse 100%', 'Тестовий дрон')).status).toBe(204);
    expect((await move(id, 'Тестовий дрон', null)).status).toBe(204);
    expect(await titlesOf(id)).toEqual(['Even Pulse 100%', 'Широкі кроки', 'Тестовий дрон']);

    const other = await create('Інший');
    expect(await list(`?containing=${tracks.get('Широкі кроки')}`)).toEqual([
      { id: other, title: 'Інший', trackCount: 0, coverUrl: null, contains: false },
      { id, title: 'Вечір вдома', trackCount: 3, coverUrl: expect.stringContaining(MUSIC_ROUTES.cover(tracks.get('Even Pulse 100%')!)), contains: true },
    ]);

    expect((await call('PATCH', PLAYLIST_ROUTES.playlist(id), ann, { title: 'Ранок' })).status).toBe(204);
    expect((await include(id, 'Широкі кроки', false)).status).toBe(204);
    expect(await details(id)).toMatchObject({ title: 'Ранок', tracks: [{ title: 'Even Pulse 100%' }, { title: 'Тестовий дрон' }] });
    expect((await list()).map(({ title }) => title)).toEqual(['Ранок', 'Інший']);
    for (const one of [id, other]) expect((await call('DELETE', PLAYLIST_ROUTES.playlist(one), ann)).status).toBe(204);
    expect((await call('DELETE', PLAYLIST_ROUTES.playlist(id), ann)).status).toBe(404);
    expect(await list()).toEqual([]);
    const [{ count }] = (await cluster.sql.$queryRaw<{ count: number }[]>`SELECT count(*)::int AS count FROM playlists.playlist_tracks`) as [{ count: number }];
    expect(count).toBe(0);
  });

  it('many tabs at once: every track has its own place and the order is one', async () => {
    const id = await create('Разом');
    const statuses = await Promise.all([...tracks.keys()].flatMap((title) => [include(id, title), include(id, title)]));
    expect(statuses.every(({ status }) => status === 204)).toBe(true);
    const before = await titlesOf(id);
    expect(before.toSorted()).toEqual([...tracks.keys()].toSorted());
    await Promise.all(before.slice(1).map((title) => move(id, title, before[0]!)));
    expect(new Set(await titlesOf(id)).size).toBe(6);
    const [{ places }] = (await cluster.sql.$queryRaw<{ places: number }[]>`SELECT count(DISTINCT position)::int AS places FROM playlists.playlist_tracks`) as [{ places: number }];
    expect(places).toBe(6);
  });

  it("somebody else's playlist is 404 for every request and stays as it was", async () => {
    const id = await create('Приватний');
    await include(id, 'Коротка нота');
    for (const attempt of [
      call('GET', PLAYLIST_ROUTES.playlist(id), bob),
      call('PATCH', PLAYLIST_ROUTES.playlist(id), bob, { title: 'x' }),
      call('DELETE', PLAYLIST_ROUTES.playlist(id), bob),
      include(id, 'Коротка нота', false, bob),
      move(id, 'Коротка нота', null, bob),
    ]) {
      expect((await attempt).status).toBe(404);
    }
    expect(await list('', bob)).toEqual([]);
    expect(await details(id)).toMatchObject({ title: 'Приватний', tracks: [{ title: 'Коротка нота' }] });
  });

  it('refuses a missing session, another site, a wrong body and unknown ids', async () => {
    const id = await create('Захищений');
    expect((await call('GET', PLAYLIST_ROUTES.list, null)).status).toBe(401);
    expect((await call('POST', PLAYLIST_ROUTES.list, null, { title: 'x' })).status).toBe(401);
    expect((await call('POST', PLAYLIST_ROUTES.list, ann, { title: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('DELETE', PLAYLIST_ROUTES.playlist(id), ann, undefined, { origin: 'https://evil.example' })).status).toBe(403);
    for (const body of [{}, { title: '' }, { title: '   ' }, { title: 'x', ownerId: 'y' }]) expect((await call('POST', PLAYLIST_ROUTES.list, ann, body)).status, JSON.stringify(body)).toBe(400);
    expect((await call('PUT', PLAYLIST_ROUTES.track(id, randomUUIDv7()), ann, { included: true })).status).toBe(404);
    expect((await call('GET', PLAYLIST_ROUTES.playlist('not-an-id'), ann)).status).toBe(404);
    expect((await call('GET', `${PLAYLIST_ROUTES.list}?containing=x`, ann)).status).toBe(400);
  });

  it('the database itself keeps owners, tracks and titles valid', async () => {
    const rows = await cluster.sql.$queryRaw<{ name: string; definition: string }[]>`
      SELECT conname AS name, pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE contype = 'f' AND connamespace = 'playlists'::regnamespace ORDER BY conname`;
    expect(rows).toEqual([
      { name: 'playlist_tracks_playlist_id_fkey', definition: 'FOREIGN KEY (playlist_id) REFERENCES playlists.playlists(id) ON UPDATE CASCADE ON DELETE CASCADE' },
      { name: 'playlist_tracks_track_id_fkey', definition: 'FOREIGN KEY (track_id) REFERENCES music.tracks(id) ON UPDATE RESTRICT ON DELETE RESTRICT' },
      { name: 'playlists_owner_id_fkey', definition: 'FOREIGN KEY (owner_id) REFERENCES users.users(id) ON UPDATE RESTRICT ON DELETE RESTRICT' },
    ]);
    await expect(cluster.sql.$executeRaw`UPDATE playlists.playlists SET title = ''`).rejects.toThrow(/playlists_title/);
  });
});
