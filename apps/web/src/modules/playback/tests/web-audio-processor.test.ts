import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SOUND, soundGraphOf } from '../domain/sound';
import { createWebAudioProcessor } from '../infrastructure/audio/web-audio-processor';
import { createHtmlAudioDriver } from '../infrastructure/drivers/html-audio-driver';

/*
 * The graph against scripted Web Audio nodes (jsdom has none): when it is built, what it is given, that the volume never
 * jumps. What a browser really plays through it is checked by e2e-real/sound-real.spec.ts.
 */
class Param {
  constructor(public value = 0) {}
  setTargetAtTime(value: number) {
    this.value = value;
  }
}
class Node {
  gain = new Param();
  frequency = new Param();
  delayTime = new Param();
  buffer: object | null = null;
  frequencyBinCount = 1024;
  constructor(_context: unknown, options: { gain?: number } = {}) {
    this.gain.value = options.gain ?? 0;
    created.push(this);
  }
  connect = vi.fn((to: unknown) => to);
  start = vi.fn();
  getByteFrequencyData = (bins: Uint8Array) => void bins.fill(255);
}
let created: Node[] = [];

function fakeContext(state: 'running' | 'suspended') {
  const waiting: (() => void)[] = [];
  const context = {
    state,
    currentTime: 0,
    sampleRate: 100,
    destination: {},
    resume: vi.fn(() => new Promise<void>((resolve) => void waiting.push(resolve))),
    close: vi.fn(async () => {}),
    createMediaElementSource: vi.fn(() => new Node(null)),
  };
  const allow = async () => {
    context.state = 'running';
    for (const resolve of waiting.splice(0)) resolve();
    await Promise.resolve();
  };
  return { context, create: vi.fn(() => context as unknown as AudioContext), allow };
}

const element = () => ({ volume: 1, paused: false }) as HTMLMediaElement;

describe('Web Audio processor', () => {
  beforeEach(() => {
    created = [];
    for (const name of ['GainNode', 'BiquadFilterNode', 'DelayNode', 'ConvolverNode', 'OscillatorNode', 'DynamicsCompressorNode', 'AnalyserNode']) vi.stubGlobal(name, Node);
    vi.stubGlobal('AudioBuffer', class { numberOfChannels = 2; getChannelData = () => new Float32Array(200); });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('leaves the element alone until the graph is needed', () => {
    const { create } = fakeContext('running');
    const processor = createWebAudioProcessor(create);
    const audio = element();
    processor.attach(audio);
    processor.apply(soundGraphOf(DEFAULT_SOUND));
    processor.wake();
    processor.setVolume(0.4);
    expect(create).not.toHaveBeenCalled();
    expect(audio.volume).toBe(0.4);
    expect(processor.readSpectrum(new Float32Array(4))).toBe(false);
  });

  it('is built once, when the context really runs; the volume moves into the graph', async () => {
    const { context, create, allow } = fakeContext('suspended');
    const processor = createWebAudioProcessor(create);
    const audio = element();
    processor.attach(audio);
    processor.setVolume(0.4);
    processor.require();
    expect(context.createMediaElementSource).not.toHaveBeenCalled(); // still plays by itself, never silent
    expect(audio.volume).toBe(0.4);
    await allow();
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(audio.volume).toBe(1);
    expect(created.some(({ gain }) => gain.value === 0.4)).toBe(true);
    processor.require();
    processor.wake();
    expect(create).toHaveBeenCalledTimes(1);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
    const levels = new Float32Array(8);
    expect(processor.readSpectrum(levels)).toBe(true);
    expect([...levels]).toEqual(Array.from({ length: 8 }, () => 1));
  });

  it('settings made before the graph reach it; the reverb has a room only while it is on', () => {
    vi.useFakeTimers();
    const { create } = fakeContext('running');
    const processor = createWebAudioProcessor(create);
    processor.attach(element());
    processor.apply(soundGraphOf({ ...DEFAULT_SOUND, bands: [6, 0, 0, 0, 0, 0], effect: 'reverb' }));
    processor.require();
    expect(created.some(({ gain }) => gain.value === 6)).toBe(true);
    expect(created.filter(({ buffer }) => buffer !== null)).toHaveLength(1);
    processor.apply(soundGraphOf(DEFAULT_SOUND));
    vi.advanceTimersByTime(1_000);
    expect(created.filter(({ buffer }) => buffer !== null)).toHaveLength(0);
    vi.useRealTimers();
  });

  it('works as the output of the driver and is closed with it', () => {
    const { context, create } = fakeContext('running');
    const processor = createWebAudioProcessor(create);
    const driver = createHtmlAudioDriver(document, processor);
    const audio = document.querySelector('audio')!;
    driver.setVolume(0.3);
    expect(audio.volume).toBeCloseTo(0.3);
    processor.require();
    expect(context.createMediaElementSource).toHaveBeenCalledWith(audio);
    driver.setVolume(0.7);
    expect(audio.volume).toBe(1);
    driver.dispose();
    expect(context.close).toHaveBeenCalledTimes(1);
    expect(document.querySelector('audio')).toBeNull();
  });
});
