import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriverEvent, PlaybackDriver } from '../application/ports/playback-driver.port';
import { createHtmlAudioDriver } from '../infrastructure/drivers/html-audio-driver';

/*
 * The driver against a scripted `<audio>` (jsdom has no media). What a real browser does with real sound is checked by
 * e2e-real/playback.spec.ts.
 */
const STREAM = { kind: 'stream', url: '/api/music/tracks/1/audio', mimeType: 'audio/wav' } as const;

describe('HtmlAudioDriver', () => {
  let driver: PlaybackDriver;
  let audio: HTMLAudioElement;
  let events: DriverEvent[];
  let facts: { paused: boolean; ended: boolean; duration: number; readyState: number; error: { code: number } | null };
  let play: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let load: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    driver = createHtmlAudioDriver(document);
    audio = document.querySelector('audio')!;
    facts = { paused: true, ended: false, duration: 30, readyState: 4, error: null };
    for (const name of Object.keys(facts) as (keyof typeof facts)[]) Object.defineProperty(audio, name, { configurable: true, get: () => facts[name] });
    Object.defineProperty(audio, 'currentTime', { configurable: true, writable: true, value: 0 });
    play = vi.fn(async () => void (facts.paused = false));
    load = vi.fn();
    Object.assign(audio, { play, load, pause: vi.fn(() => void (facts.paused = true)) });
    events = [];
    driver.subscribe((event) => events.push(event));
  });
  afterEach(() => driver.dispose());

  const fire = (type: string) => audio.dispatchEvent(new Event(type));
  const loaded = async (positionMs = 0) => {
    const promise = driver.load(STREAM, { positionMs });
    fire('loadedmetadata');
    await promise;
  };

  it('is one hidden element of the document, reused for every track', async () => {
    expect(audio.parentElement).toBe(document.body);
    expect(audio.hidden).toBe(true);
    await loaded();
    await loaded();
    expect(document.querySelectorAll('audio')).toHaveLength(1);
    expect(audio.getAttribute('src')).toBe(STREAM.url);
    expect(play).not.toHaveBeenCalled(); // loading never starts sound
  });

  it('load resolves with the duration and at the asked position', async () => {
    await loaded(12_500);
    expect(audio.currentTime).toBe(12.5);
    expect(driver.positionMs()).toBe(12_500);
    expect(driver.durationMs()).toBe(30_000);
  });

  it('reports the events of the element as it is now', async () => {
    await loaded();
    driver.play();
    fire('playing');
    fire('waiting');
    fire('timeupdate');
    facts.paused = true;
    fire('playing'); // late: paused meanwhile
    fire('pause');
    facts.ended = true;
    fire('pause'); // the one before `ended`
    fire('ended');
    expect(events.map(({ type }) => type)).toEqual(['started', 'waiting', 'position', 'stopped', 'ended']);
  });

  it('a refusal of the browser is `blocked`; an interrupted play is nothing', async () => {
    await loaded();
    play.mockRejectedValueOnce(new DOMException('no gesture', 'NotAllowedError'));
    driver.play();
    await vi.waitFor(() => expect(events).toEqual([{ type: 'blocked' }]));
    play.mockRejectedValueOnce(new DOMException('interrupted', 'AbortError'));
    driver.play();
    play.mockRejectedValueOnce(new DOMException('no gesture', 'NotAllowedError'));
    driver.play();
    driver.pause(); // the user changed their mind before the answer
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(events).toHaveLength(1);
  });

  it.each([
    [2, 'network'],
    [3, 'decode'],
    [4, 'unsupported'],
  ])('media error %i is `%s`, in a load and later', async (code, error) => {
    const promise = driver.load(STREAM, { positionMs: 0 });
    facts.error = { code };
    fire('error');
    await expect(promise).rejects.toMatchObject({ code: error });
    expect(events).toEqual([]);
    facts.error = null;
    await loaded();
    facts.error = { code };
    fire('error');
    expect(events).toEqual([{ type: 'failed', error }]);
  });

  it('after unload nothing is reported and nothing is requested', async () => {
    await loaded();
    driver.unload();
    expect(audio.hasAttribute('src')).toBe(false);
    for (const type of ['error', 'pause', 'ended', 'timeupdate', 'playing']) fire(type);
    expect(events).toEqual([]);
    expect(driver.positionMs()).toBeNull();
    load.mockClear();
    driver.unload();
    expect(load).not.toHaveBeenCalled();
  });

  it('an embed is not for this driver; dispose removes the element', async () => {
    await expect(driver.load({ kind: 'embed', embedRef: 'x' }, { positionMs: 0 })).rejects.toMatchObject({ code: 'unsupported' });
    driver.dispose();
    driver.dispose();
    expect(document.querySelector('audio')).toBeNull();
  });
});
