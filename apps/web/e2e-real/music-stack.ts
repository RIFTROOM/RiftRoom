import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { AUTH_ROUTES } from '@riftroom/contracts';
import { settled } from '../e2e/helpers';

/*
 * What the specs that listen to real audio share: an account on the running stack, the places of the page, and a probe
 * of every media element the page makes. The tracks are the synthesised fixtures (apps/api/tooling/music-fixtures.mjs).
 */

const MAILPIT = process.env.RIFTROOM_E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025';
const API = `http://127.0.0.1:${process.env.RIFTROOM_API_PORT ?? '3000'}`;
const WEB = `http://localhost:${process.env.RIFTROOM_E2E_WEB_PORT ?? '5174'}`;
/** The account of the running spec. One worker runs every spec and loads this module once, so each spec registers its own. */
let account = { email: '', password: '' };

export const LONG = 'Тестовий дрон'; // 90 s
export const SHORT_ONE = 'Коротка нота'; // 3 s
export const SHORT_TWO = 'Друга коротка нота'; // 3 s

export const rail = (page: Page) => page.getByRole('navigation', { name: 'Основна навігація' });
export const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
export const player = (page: Page) => page.getByRole('region', { name: 'Плеєр', exact: true });
export const playRow = (page: Page, title: string) => stage(page).getByRole('list', { name: 'Треки' }).getByRole('button', { name: new RegExp(`^(Відтворити|Пауза):\\s+${title}\\s`) });
/** The track the player holds, by its name in the player. */
export const holds = (page: Page, title: string) => player(page).getByRole('button', { name: new RegExp(`^Зараз грає:\\s+${title}\\s`) });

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
export async function watchAudio(page: Page): Promise<void> {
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

export const calls = (page: Page, type: string) => page.evaluate((name) => window.probe.calls.filter((call) => call.type === name).length, type);
export const currentTime = (page: Page) => page.evaluate(() => window.probe.player()?.currentTime ?? -1);
export const isPaused = (page: Page) => page.evaluate(() => window.probe.player()?.paused ?? true);

/** Registers and verifies a new account; `signIn` uses it from now on. */
export async function verifiedAccount(request: APIRequestContext): Promise<void> {
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  const { email, password } = (account = { email: `pb-${run}@riftroom.test`, password: `rift playback ${run} пароль` });
  const register = await request.post(`${API}${AUTH_ROUTES.register}`, {
    data: { email, handle: `pb_${run}`, displayName: 'Синтетичний Слухач', password },
    headers: { Origin: WEB },
  });
  expect(register.status(), 'register').toBe(202);
  let token: string | undefined;
  await expect
    .poll(
      async () => {
        const list = (await (await fetch(`${MAILPIT}/api/v1/messages?limit=500`)).json()) as { messages: { ID: string; To: { Address: string }[] }[] };
        const mail = list.messages.find((message) => message.To.some((to) => to.Address === email));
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
export async function signIn(page: Page): Promise<void> {
  const response = await page.context().request.post(`${WEB}${AUTH_ROUTES.login}`, { data: account, headers: { Origin: WEB } });
  expect(response.status(), 'sign-in').toBe(200);
}

/** The library of a signed-in listener; nothing plays yet. */
export async function openMusic(page: Page): Promise<void> {
  await watchAudio(page);
  await signIn(page);
  await page.goto('/music/library');
  await expect(playRow(page, LONG)).toBeVisible();
  await settled(page);
}

export async function play(page: Page, title: string): Promise<void> {
  await playRow(page, title).click();
  await expect(holds(page, title)).toBeVisible();
  await expect(playRow(page, title), 'the row says it is the current track').toHaveAttribute('aria-current', 'true');
  await expect.poll(() => currentTime(page), { message: `${title} is playing` }).toBeGreaterThan(0.2);
}
