import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test';
import { AUTH_ROUTES } from '@riftroom/contracts';
import { axeViolations } from '../e2e/helpers';

// Stage 8 — real playback, end to end: Web (vite dev, local-API opt-in) → /api through the Vite proxy → API → the local
// audio library with the synthesised fixtures (npm run music:fixtures, music:import) → Chrome's own <audio>. Nothing is
// mocked: what is measured is the element's currentTime against the clock, the signal that comes out of it and every
// play() the page makes. Needs RIFTROOM_E2E_MUSIC=1 — a stack whose API has RIFTROOM_MUSIC_STORAGE_DIR and the fixtures
// imported (docs/implementation/PLAYBACK_MUSIC.md §8).

test.skip(process.env.RIFTROOM_E2E_MUSIC !== '1', 'needs a stack with the imported audio fixtures (RIFTROOM_E2E_MUSIC=1)');

const MAILPIT = process.env.RIFTROOM_E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025';
const API = `http://127.0.0.1:${process.env.RIFTROOM_API_PORT ?? '3000'}`;
const WEB = `http://localhost:${process.env.RIFTROOM_E2E_WEB_PORT ?? '5174'}`;
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.toLowerCase();
const EMAIL = `pb-${RUN}@riftroom.test`;
const PASSWORD = `rift playback ${RUN} пароль`;

const LONG = 'Тестовий дрон'; // 90 s
const SHORT_ONE = 'Коротка нота'; // 3 s
const SHORT_TWO = 'Друга коротка нота'; // 3 s
/** 16-bit mono at 22 050 Hz after a 44-byte header. */
const BYTES_PER_SECOND = 44_100;

const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
const dock = (page: Page) => page.getByRole('complementary', { name: 'Віджети' });
const mini = (page: Page) => page.getByRole('region', { name: 'Міні-плеєр' });
const results = (page: Page) => stage(page).getByRole('list', { name: 'Треки' });
const queue = (page: Page) => stage(page).getByRole('list', { name: 'Далі в черзі' });
const now = (page: Page) => stage(page).locator('[data-slot="music-now"]');
const playRow = (page: Page, title: string) => results(page).getByRole('button', { name: new RegExp(`^Відтворити:\\s+${title}\\s`) });

interface Probe {
  calls: { type: string; at: number }[];
  created: number;
  samples: { at: number; time: number; src: string; paused: boolean; element: HTMLMediaElement }[];
  player(): HTMLAudioElement | null;
}
declare global {
  interface Window {
    probe: Probe;
  }
}

/** Counts every media element and every play / pause / load the page makes, and samples the player 20 times a second. */
async function watchAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const probe: Probe = { calls: [], created: 0, samples: [], player: () => document.querySelector('audio') };
    window.probe = probe;
    for (const type of ['play', 'pause', 'load'] as const) {
      const original = HTMLMediaElement.prototype[type] as (this: HTMLMediaElement) => unknown;
      Object.defineProperty(HTMLMediaElement.prototype, type, {
        configurable: true,
        value(this: HTMLMediaElement) {
          probe.calls.push({ type, at: performance.now() });
          return original.call(this);
        },
      });
    }
    const create = Document.prototype.createElement as (this: Document, name: string, options?: ElementCreationOptions) => HTMLElement;
    Document.prototype.createElement = function createElement(this: Document, name: string, options?: ElementCreationOptions) {
      if (/^(audio|video)$/i.test(name)) probe.created += 1;
      return create.call(this, name, options);
    } as typeof Document.prototype.createElement;
    const NativeAudio = window.Audio;
    window.Audio = new Proxy(NativeAudio, {
      construct(target, args) {
        probe.created += 1;
        return Reflect.construct(target, args) as object;
      },
    });
    setInterval(() => {
      const element = probe.player();
      if (element) probe.samples.push({ at: performance.now(), time: element.currentTime, src: element.currentSrc, paused: element.paused, element });
    }, 50);
  });
}

const calls = (page: Page, type: string) => page.evaluate((name) => window.probe.calls.filter((call) => call.type === name).length, type);
const currentTime = (page: Page) => page.evaluate(() => window.probe.player()?.currentTime ?? -1);
const isPaused = (page: Page) => page.evaluate(() => window.probe.player()?.paused ?? true);

/** The loudest sample of the signal the element puts out now (0 — silence, 1 — full scale). */
const loudness = (page: Page) =>
  page.evaluate(async () => {
    const element = window.probe.player() as HTMLAudioElement & { captureStream(): MediaStream };
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(element.captureStream()).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let round = 0; round < 20; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      analyser.getFloatTimeDomainData(data);
      for (const value of data) peak = Math.max(peak, Math.abs(value));
    }
    await context.close();
    return peak;
  });

async function verifiedAccount(request: APIRequestContext): Promise<void> {
  const register = await request.post(`${API}${AUTH_ROUTES.register}`, {
    data: { email: EMAIL, handle: `pb_${RUN}`, displayName: 'Синтетичний Слухач', password: PASSWORD },
    headers: { Origin: WEB },
  });
  expect(register.status(), 'register').toBe(202);
  let token: string | undefined;
  await expect
    .poll(
      async () => {
        const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=500`)).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
        const mail = list.messages.find((message) => message.To.some((to) => to.Address === EMAIL));
        if (!mail) return false;
        const body = (await (await fetch(`${MAILPIT}/api/v1/message/${mail.ID}`)).json()) as { Text: string };
        token = /verify-email#token=([A-Za-z0-9_-]+)/.exec(body.Text)?.[1];
        return token !== undefined;
      },
      { message: 'the verification mail in Mailpit', timeout: 30_000 },
    )
    .toBe(true);
  expect((await request.post(`${API}${AUTH_ROUTES.verifyEmail}`, { data: { token }, headers: { Origin: WEB } })).status(), 'verify').toBe(200);
}

/** Straight to the API, so most tests need no form; the cookie lands in the page's context. */
async function signIn(page: Page): Promise<void> {
  const response = await page.context().request.post(`${WEB}${AUTH_ROUTES.login}`, { data: { email: EMAIL, password: PASSWORD }, headers: { Origin: WEB } });
  expect(response.status(), 'sign-in').toBe(200);
}

async function openMusic(page: Page): Promise<void> {
  await watchAudio(page);
  await signIn(page);
  await page.goto('/music');
  await expect(playRow(page, LONG)).toBeVisible();
}

async function play(page: Page, title: string): Promise<void> {
  await playRow(page, title).click();
  await expect(now(page).getByRole('heading', { level: 3, name: title, exact: true })).toBeVisible();
  await expect(playRow(page, title), 'the row says it is the current track').toHaveAttribute('aria-current', 'true');
  await expect.poll(() => currentTime(page), { message: `${title} is playing` }).toBeGreaterThan(0.2);
}

test.describe.configure({ mode: 'serial' });

test.describe('Real playback (Stage 8)', () => {
  test.beforeAll(async ({ playwright }) => {
    const request = await playwright.request.newContext();
    await verifiedAccount(request);
    await request.dispose();
  });

  test('a guest: no library, no audio element, no request for music', async ({ page }) => {
    const music: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/music')) music.push(request.url());
    });
    await watchAudio(page);
    await page.goto('/music');
    await expect(stage(page).getByText('Увійдіть в акаунт, щоб шукати й слухати музику.')).toBeVisible();
    expect(music).toEqual([]);
    expect(await page.evaluate(() => window.probe.created)).toBe(0);
  });

  test('20 moves and navigations: one element, one play(), the sound never stops or starts again', async ({ page }) => {
    await openMusic(page);
    expect(await page.evaluate(() => window.probe.created), 'nothing plays before a press').toBe(0);
    await play(page, LONG);
    expect(await loudness(page), 'a real signal comes out').toBeGreaterThan(0.05);
    const engine = await stage(page).locator('[data-playback-engine]').getAttribute('data-playback-engine');
    const started = await page.evaluate(() => {
      (window as unknown as { first: HTMLAudioElement | null }).first = window.probe.player();
      return { samples: window.probe.samples.length, at: performance.now() };
    });

    const home = () => rail(page).getByRole('link', { name: 'Головна', exact: true }).click();
    const chat = () => rail(page).getByRole('link', { name: 'Чат', exact: true }).click();
    const collapse = () => stage(page).getByRole('button', { name: 'Згорнути музику' }).click();
    const expand = () => dock(page).getByRole('button', { name: 'Відкрити музику' }).click();
    const inStage = () => expect(now(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    const inDock = () => expect(dock(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    const inMini = () => expect(mini(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    const phone = () => page.setViewportSize({ width: 390, height: 844 });
    const desktop = () => page.setViewportSize({ width: 1440, height: 900 });

    const moves: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ['page → context panel', collapse, inDock],
      ['context panel → page', expand, inStage],
      ['to Chat', chat, inDock],
      ['Chat → Music', expand, inStage],
      ['to Home', home, inDock],
      ['back', () => page.goBack(), inStage],
      ['back again', () => page.goBack(), inDock],
      ['forward', () => page.goForward(), inStage],
      ['page → context panel 2', collapse, inDock],
      ['to Chat 2', chat, inDock],
      ['to a phone: mini player', phone, inMini],
      ['mini player → page', () => mini(page).getByRole('button', { name: /^Відкрити музику/ }).click(), inStage],
      ['back to the mini player', () => page.goBack(), inMini],
      ['to a desktop: context panel', desktop, inDock],
      ['to Home 2', home, inDock],
      ['context panel → page 2', expand, inStage],
      ['page → context panel 3', collapse, inDock],
      ['to the profile', () => rail(page).getByRole('link', { name: /Синтетичний Слухач/ }).click(), () => expect(page).toHaveURL(/\/account$/)],
      ['back from the profile', () => page.goBack(), inDock],
      ['context panel → page 3', expand, inStage],
    ];
    expect(moves).toHaveLength(20);
    for (const [name, move, check] of moves) {
      await test.step(name, async () => {
        await move();
        await check();
        await page.waitForTimeout(400);
      });
    }

    const report = await page.evaluate(({ samples: from, at }) => {
      const samples = window.probe.samples.slice(from);
      let largestStepBack = 0;
      let longestStandstill = 0;
      let movedAt = samples[0]!.at;
      for (const [index, sample] of samples.entries()) {
        const before = samples[index - 1];
        if (!before) continue;
        largestStepBack = Math.max(largestStepBack, before.time - sample.time);
        if (sample.time > before.time) movedAt = sample.at;
        else longestStandstill = Math.max(longestStandstill, sample.at - movedAt);
      }
      const last = samples.at(-1)!;
      return {
        samples: samples.length,
        largestStepBack,
        longestStandstill,
        clock: (last.at - samples[0]!.at) / 1000,
        music: last.time - samples[0]!.time,
        sources: new Set(samples.map(({ src }) => src)).size,
        elements: new Set(samples.map(({ element }) => element)).size,
        everPaused: samples.some(({ paused }) => paused),
        sameElement: window.probe.player() === (window as unknown as { first: HTMLAudioElement }).first,
        created: window.probe.created,
        inDocument: document.querySelectorAll('audio, video').length,
        insideRoot: document.querySelector('#root audio') !== null,
        plays: window.probe.calls.filter(({ type }) => type === 'play').length,
        laterCalls: window.probe.calls.filter((call) => call.at > at).map(({ type }) => type),
      };
    }, started);
    process.stdout.write(`20 moves: ${JSON.stringify(report)}\n`);

    expect(report).toMatchObject({ largestStepBack: 0, sources: 1, elements: 1, everPaused: false, sameElement: true, created: 1, inDocument: 1, insideRoot: false, plays: 1, laterCalls: [] });
    // It went on at the speed of the clock: nothing was skipped, repeated or waited for.
    expect(Math.abs(report.music - report.clock)).toBeLessThan(0.5);
    expect(report.longestStandstill).toBeLessThan(500);
    expect(await stage(page).locator('[data-playback-engine]').getAttribute('data-playback-engine')).toBe(engine);
    expect(await loudness(page), 'and it can still be heard').toBeGreaterThan(0.05);
  });

  test('pause, resume, seek: the position holds, and a seek past the buffer asks the API for just those bytes', async ({ page }) => {
    // A slow line, so Chrome cannot have the whole file before the seek.
    const cdp = await page.context().newCDPSession(page);
    await openMusic(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 120_000, uploadThroughput: 120_000 });
    const ranges: { asked: string; status: number; from: number }[] = [];
    page.on('response', (response) => {
      if (!response.url().endsWith('/audio')) return;
      const { 'content-range': range = '' } = response.headers();
      ranges.push({ asked: response.request().headers()['range'] ?? '', status: response.status(), from: Number(/^bytes (\d+)-/.exec(range)?.[1] ?? -1) });
    });
    await play(page, LONG);

    await now(page).getByRole('button', { name: 'Пауза' }).click();
    await expect(now(page).getByRole('button', { name: 'Відтворити' })).toBeVisible();
    const held = await currentTime(page);
    await page.waitForTimeout(700);
    expect(await currentTime(page)).toBe(held);
    await now(page).getByRole('button', { name: 'Відтворити' }).click();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(held);
    expect(await currentTime(page), 'resumed, not restarted').toBeLessThan(held + 5);
    expect(await calls(page, 'play')).toBe(2);

    const slider = now(page).getByRole('slider', { name: 'Позиція відтворення' });
    const buffered = await page.evaluate(() => {
      const { buffered: b } = window.probe.player()!;
      return b.length > 0 ? b.end(b.length - 1) : 0;
    });
    expect(buffered, 'the end of the track is not here yet').toBeLessThan(75);
    // A press on the track of the slider at 90 %: 81 s.
    const box = (await now(page).locator('[data-slot="slider"]').first().boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.9, box.y + box.height / 2);
    await expect.poll(() => currentTime(page), { message: 'plays on from the new place' }).toBeGreaterThan(81);
    expect(await currentTime(page)).toBeLessThan(88);
    const jump = ranges.find(({ from }) => from > 60 * BYTES_PER_SECOND);
    process.stdout.write(`ranges: ${JSON.stringify(ranges)}\n`);
    expect(jump, 'a request from the middle of the file').toMatchObject({ status: 206 });
    expect(jump!.asked).toBe(`bytes=${jump!.from}-`);
    expect(Math.abs(jump!.from / BYTES_PER_SECOND - 81)).toBeLessThan(6);
    expect(await calls(page, 'play'), 'a seek is not a play').toBe(2);
    expect(await loudness(page)).toBeGreaterThan(0.05);

    // Keyboard: one second per arrow.
    await now(page).getByRole('button', { name: 'Пауза' }).click();
    await slider.focus();
    await page.keyboard.press('Home');
    await expect.poll(() => currentTime(page)).toBe(0);
    for (let press = 0; press < 3; press += 1) await page.keyboard.press('ArrowRight');
    await expect.poll(() => currentTime(page)).toBeCloseTo(3, 1);
    await expect(slider).toHaveAttribute('aria-valuetext', '0:03 з 1:30');
    expect(await isPaused(page), 'seeking in a paused track stays silent').toBe(true);
    expect(await page.evaluate(() => window.probe.created)).toBe(1);
  });

  test('search and the queue: order, next, previous, the end of a track — always the one element', async ({ page }) => {
    await openMusic(page);
    // Only the page scrolls: with a frame that could, a jump to a row (find in page) would push the header away for good.
    expect(await page.locator('[data-slot="workspace-frame"]').evaluate((frame) => frame.scrollHeight - frame.clientHeight)).toBe(0);
    const search = stage(page).getByRole('searchbox', { name: 'Пошук треків' });
    await search.fill('НОТА');
    await expect(results(page).getByRole('listitem')).toHaveCount(2);
    await search.fill('немає такого');
    await expect(stage(page).getByText('Нічого не знайдено.')).toBeVisible();
    await search.fill('');
    await expect(results(page).getByRole('listitem')).toHaveCount(6);

    await play(page, SHORT_ONE);
    for (const title of [LONG, SHORT_TWO]) await results(page).getByRole('button', { name: `Додати в чергу: ${title}`, exact: true }).click();
    await expect(queue(page).getByRole('listitem')).toHaveCount(2);
    await queue(page).getByRole('button', { name: `Вище в черзі: ${SHORT_TWO}` }).click();
    await expect(queue(page).getByRole('listitem').first()).toContainText(SHORT_TWO);
    expect(await calls(page, 'play'), 'editing the queue starts nothing').toBe(1);

    // 3 s later the next one starts by itself, then the long one.
    await expect(now(page).getByRole('heading', { level: 3, name: SHORT_TWO })).toBeVisible();
    await expect(now(page).getByRole('heading', { level: 3, name: LONG })).toBeVisible();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(0.2);
    expect(await calls(page, 'play'), 'one play() per track').toBe(3);
    await expect(stage(page).getByText('Черга порожня.')).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);

    await now(page).getByRole('button', { name: 'Попередній трек' }).click();
    await expect(now(page).getByRole('heading', { level: 3, name: SHORT_TWO })).toBeVisible();
    await now(page).getByRole('button', { name: 'Наступний трек' }).click();
    await expect(now(page).getByRole('heading', { level: 3, name: LONG })).toBeVisible();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(0.2);

    await results(page).getByRole('button', { name: `Додати в чергу: ${SHORT_ONE}`, exact: true }).click();
    await queue(page).getByRole('button', { name: `Прибрати з черги: ${SHORT_ONE}`, exact: true }).click();
    await expect(stage(page).getByText('Черга порожня.')).toBeVisible();
    expect(await isPaused(page)).toBe(false);
    expect(await page.evaluate(() => [window.probe.created, document.querySelectorAll('audio').length])).toEqual([1, 1]);
  });

  test('"liked" is saved on the server; a reload keeps it and starts no sound', async ({ page }) => {
    await openMusic(page);
    const liked = stage(page).getByRole('list', { name: 'Вподобане' });
    const heart = results(page).getByRole('button', { name: `Додати до вподобаного: ${LONG}` });
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT');
    await heart.click();
    expect((await saved).status()).toBe(204);
    await expect(liked.getByRole('listitem')).toHaveCount(1);
    await play(page, LONG);
    await expect(now(page).getByRole('button', { name: 'Додати до вподобаного' })).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(liked).toContainText(LONG);
    await expect(heart).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(1_000);
    expect(await page.evaluate(() => [window.probe.created, window.probe.calls.length]), 'no hidden start after a reload').toEqual([0, 0]);
    const removed = page.waitForResponse((response) => response.request().method() === 'PUT');
    await heart.click();
    expect((await removed).status()).toBe(204);
    await expect(stage(page).getByText(/Позначте трек сердечком/)).toBeVisible();
  });

  test('the browser blocks a start without a gesture: the player says so, stays silent, and one press plays', async ({ page }) => {
    await watchAudio(page);
    await signIn(page);
    // Playwright's own evaluate() counts as a gesture, so the page itself does it: a scripted click, as a page that
    // tries to start sound on its own would. `activated` proves that Chrome had seen no gesture before it.
    await page.addInitScript(() => {
      const timer = setInterval(() => {
        const row = [...document.querySelectorAll<HTMLButtonElement>('ul button')].find((button) => button.textContent?.startsWith('Відтворити:'));
        if (!row) return;
        clearInterval(timer);
        (window as unknown as { activated: boolean }).activated = navigator.userActivation.hasBeenActive;
        row.click();
      }, 50);
    });
    await page.goto('/music');
    await page.waitForTimeout(5_000);
    expect(await page.evaluate(() => (window as unknown as { activated?: boolean }).activated)).toBe(false);
    await expect(now(page).getByRole('alert')).toHaveText('Браузер не дозволив почати звук. Натисніть «Відтворити».');
    await expect(now(page).getByRole('button', { name: 'Відтворити' })).toBeEnabled();
    expect(await page.evaluate(() => [window.probe.player()!.paused, window.probe.player()!.currentTime])).toEqual([true, 0]);
    expect(await calls(page, 'play'), 'no second attempt by itself').toBe(1);

    await now(page).getByRole('button', { name: 'Відтворити' }).click();
    await expect.poll(() => currentTime(page)).toBeGreaterThan(0.2);
    await expect(now(page).getByRole('alert')).toHaveCount(0);
    expect(await calls(page, 'play')).toBe(2);
  });

  // Failures put in at the browser's network layer: emulated "offline" lets a running media download finish.
  for (const [name, lose] of [
    ['the network goes away', (route: Route) => route.abort('internetdisconnected')],
    ['the server fails', (route: Route) => route.fulfill({ status: 502 })],
  ] as const) {
    test(`${name} and comes back: the position stays, and it plays on only after a press`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await openMusic(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 120_000, uploadThroughput: 120_000 });
      await play(page, LONG);
      await page.route('**/api/music/**', lose);
      const box = (await now(page).locator('[data-slot="slider"]').first().boundingBox())!;
      await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2); // 72 s: not buffered
      await expect(now(page).getByRole('alert')).toContainText('Немає зв’язку із сервером', { timeout: 30_000 });
      await expect(now(page).getByRole('slider', { name: 'Позиція відтворення' })).toHaveAttribute('aria-valuetext', '1:12 з 1:30');
      expect(await axeViolations(page)).toEqual([]);
      const plays = await calls(page, 'play');

      await page.unroute('**/api/music/**', lose);
      await page.waitForTimeout(3_000);
      expect(await calls(page, 'play'), 'nothing starts by itself').toBe(plays);
      expect(await isPaused(page)).toBe(true);
      await now(page).getByRole('button', { name: 'Відтворити' }).click();
      await expect.poll(() => currentTime(page), { message: 'goes on from the same place' }).toBeGreaterThan(72);
      expect(await currentTime(page)).toBeLessThan(80);
      await expect(now(page).getByRole('alert')).toHaveCount(0);
      expect(await calls(page, 'play')).toBe(plays + 1);
      expect(await page.evaluate(() => window.probe.created)).toBe(1);
    });
  }

  test('a withdrawn track and an ended session are said in words; signing out is silence', async ({ page }) => {
    await openMusic(page);
    // The operator's own command, while the list is open.
    await promisify(execFile)('node', ['dist/music-import.js', '--withdraw', 'fixture-slow-steps'], { cwd: new URL('../../api/', import.meta.url) });
    await playRow(page, 'Повільні кроки').click();
    await expect(now(page).getByRole('alert')).toHaveText('Цей трек більше недоступний.');
    await play(page, LONG);
    await expect(now(page).getByRole('alert')).toHaveCount(0);

    await page.context().clearCookies();
    await playRow(page, 'Широкі кроки').click();
    await expect(stage(page).getByText('Увійдіть в акаунт, щоб шукати й слухати музику.')).toBeVisible();
    expect(await page.evaluate(() => [window.probe.player()!.paused, window.probe.player()!.hasAttribute('src')])).toEqual([true, false]);
  });
});
