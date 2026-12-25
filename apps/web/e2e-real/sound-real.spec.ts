import { expect, test, type Page } from '@playwright/test';
import { calls, currentTime, LONG, openMusic, play, player, rail, signIn, stage, verifiedAccount, watchAudio } from './music-stack';

// The sound (DESIGN D-17) end to end: a real track through Chrome's own audio graph. What is measured is the signal on
// its way to the loudspeakers — behind the equalizer, the effects and the volume. The stack is the one of playback-real.

test.skip(process.env.RIFTROOM_E2E_MUSIC !== '1', 'needs a stack with the imported audio fixtures (RIFTROOM_E2E_MUSIC=1)');

declare global {
  interface Window {
    tap: { contexts: number; output: AnalyserNode | null };
  }
}

/** Listens to whatever a page connects to the loudspeakers. */
async function tapOutput(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const tap: Window['tap'] = { contexts: 0, output: null };
    window.tap = tap;
    window.AudioContext = new Proxy(window.AudioContext, {
      construct(target, args) {
        tap.contexts += 1;
        return Reflect.construct(target, args) as object;
      },
    });
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
    AudioNode.prototype.connect = function tapped(this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        tap.output = new AnalyserNode(this.context, { fftSize: 8192, smoothingTimeConstant: 0 });
        connect.call(this, tap.output);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}

/** The strongest partial of the drone (110–220 Hz) over two of its notes, in dBFS. */
const level = (page: Page) =>
  page.evaluate(async () => {
    const output = window.tap.output!;
    const bins = new Float32Array(output.frequencyBinCount);
    const width = output.context.sampleRate / output.fftSize;
    let loudest = -200;
    // A knob glides, and the analyser looks 0.2 s back: the sound before the change is not measured.
    await new Promise((resolve) => setTimeout(resolve, 600));
    for (let round = 0; round < 35; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      output.getFloatFrequencyData(bins);
      for (let bin = Math.floor(90 / width); bin <= 240 / width; bin += 1) loudest = Math.max(loudest, bins[bin]!);
    }
    return loudest;
  });

/** How many pixels of the graph are drawn on: the spectrum. */
const drawn = (page: Page) =>
  stage(page)
    .locator('[data-slot="equalizer-graph"] canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let index = 3; index < data.length; index += 4) if (data[index]! > 0) count += 1;
      return count;
    });

const openSound = (page: Page) => player(page).getByRole('button', { name: 'Звучання' }).click();
const contexts = (page: Page) => page.evaluate(() => window.tap.contexts);

test.describe.configure({ mode: 'serial' });

test.describe('Sound through Web Audio', () => {
  test.beforeAll(async ({ playwright }) => {
    const request = await playwright.request.newContext();
    await verifiedAccount(request);
    await request.dispose();
  });

  test('the graph is built only for the Sound view, joins a playing track without a break, and shows its spectrum', async ({ page }) => {
    await tapOutput(page);
    await openMusic(page);
    await play(page, LONG);
    expect(await contexts(page), 'no graph for whoever only listens').toBe(0);
    const from = await page.evaluate(() => window.probe.samples.length);
    await openSound(page);
    await expect.poll(() => page.evaluate(() => window.tap.output !== null)).toBe(true);
    expect(await level(page), 'the track comes out of the graph').toBeGreaterThan(-60);
    expect(await drawn(page)).toBeGreaterThan(200);

    const { back, elements, paused } = await page.evaluate((start) => {
      const samples = window.probe.samples.slice(start);
      return {
        back: Math.max(...samples.slice(1).map((sample, index) => samples[index]!.time - sample.time)),
        elements: new Set(samples.map(({ element }) => element)).size,
        paused: samples.some((sample) => sample.paused),
      };
    }, from);
    expect(back, 'the position never went back').toBeLessThanOrEqual(0);
    expect({ elements, paused }).toEqual({ elements: 1, paused: false });
    expect(await calls(page, 'play')).toBe(1);

    // The graph goes on in the Chat, and coming back does not make another one.
    await rail(page).getByRole('link', { name: 'Чат', exact: true }).click();
    expect(await level(page)).toBeGreaterThan(-60);
    await page.goBack();
    await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
    expect(await contexts(page)).toBe(1);
    expect(await calls(page, 'play')).toBe(1);
  });

  test('a band, an effect, the switch and the volume are heard', async ({ page }) => {
    await tapOutput(page);
    await openMusic(page);
    await play(page, LONG);
    await openSound(page);
    await expect.poll(() => page.evaluate(() => window.tap.output !== null)).toBe(true);
    const plain = await level(page);

    const band = stage(page).getByRole('slider', { name: '150 Гц', exact: true });
    for (let press = 0; press < 4; press += 1) await band.press('PageDown');
    await expect(band).toHaveAttribute('aria-valuenow', '-12');
    const cut = await level(page);
    const processing = stage(page).getByRole('switch', { name: 'Обробка звуку' });
    await processing.click();
    const off = await level(page);
    await processing.click();
    await stage(page).getByRole('button', { name: 'Скинути еквалайзер' }).click();
    await stage(page).getByRole('button', { name: 'Телефон' }).click();
    const telephone = await level(page);
    process.stdout.write(`levels, dBFS: ${JSON.stringify({ plain, cut, off, telephone })}\n`);
    expect(plain - cut, 'the band at −12 dB').toBeGreaterThan(5);
    expect(Math.abs(plain - off), 'switched off: as recorded').toBeLessThan(2);
    expect(plain - telephone, 'a telephone has no bass').toBeGreaterThan(10);

    // The volume is behind the spectrum: silence outside, the bars still move.
    await player(page).getByRole('button', { name: 'Вимкнути звук' }).click();
    await page.waitForTimeout(500);
    expect(await level(page)).toBeLessThan(-90);
    expect(await drawn(page)).toBeGreaterThan(200);
  });

  test('after a reload the setting is still heard: the graph waits for the first press', async ({ page }) => {
    await tapOutput(page);
    await watchAudio(page);
    await signIn(page);
    await page.goto('/music/sound');
    await stage(page).getByRole('button', { name: 'Телефон' }).click();
    await page.goto('/music/library');
    await play(page, LONG);
    await expect.poll(() => page.evaluate(() => window.tap.output !== null), { message: 'the effect needs the graph' }).toBe(true);
    const telephone = await level(page);
    expect(telephone, 'something is heard').toBeGreaterThan(-100);
    await openSound(page);
    await expect(stage(page).getByRole('button', { name: 'Телефон' })).toHaveAttribute('aria-pressed', 'true');
    await stage(page).getByRole('button', { name: 'Без ефекту' }).click();
    expect(await level(page)).toBeGreaterThan(telephone + 10);
    await expect.poll(() => currentTime(page)).toBeGreaterThan(5);
    expect(await calls(page, 'play')).toBe(1);
  });
});
