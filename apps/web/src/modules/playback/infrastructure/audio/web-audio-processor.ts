import type { SoundProcessor } from '../../application/ports/sound-processor.port';
import { EQUALIZER_BANDS_HZ, type SoundGraphSettings } from '../../domain/sound';
import type { MediaOutput } from '../drivers/media-output';

/** A knob reaches its new value in about 3 × this many seconds: no clicks while dragging. */
const GLIDE_SECONDS = 0.018;
const REVERB_SECONDS = 2;
/** The slow wave of "underwater wave" and "chorus". */
const WAVE_HZ = 0.36;
/** Silence of the reverb after it is turned off, before its buffer is dropped: an idle convolver still costs CPU. */
const REVERB_RELEASE_MS = 400;
/** The spectrum begins at the second bin of the analyser and ends at the 780th: ≈ 45 Hz – 18 kHz at 48 kHz. */
const SPECTRUM = { firstBin: 2, ratio: 390 } as const;

interface Graph {
  apply(settings: SoundGraphSettings): void;
  setVolume(volume: number): void;
  readonly analyser: AnalyserNode;
}

export interface WebAudioProcessor extends SoundProcessor, MediaOutput {}

/**
 * Web Audio around the driver's one `<audio>` element. An element can be led into a graph once and never back, and a
 * graph is silent until its context runs — so it is built only when a setting or the spectrum needs it, and only after the
 * context has really started. Until then, and for whoever never opens the equalizer, the element plays by itself.
 */
export function createWebAudioProcessor(createContext: () => AudioContext | null = systemContext): WebAudioProcessor {
  let element: HTMLMediaElement | null = null;
  let context: AudioContext | null = null;
  let graph: Graph | null = null;
  let settings: SoundGraphSettings | null = null;
  let volume = 1;
  let required = false;
  let disposed = false;
  let bins = new Uint8Array(0);

  function connect(): void {
    if (graph || disposed || !element || !context || context.state !== 'running') return;
    graph = buildGraph(context, element);
    // The volume moves behind the analyser: a quiet player still shows the whole spectrum.
    element.volume = 1;
    graph.setVolume(volume);
    if (settings) graph.apply(settings);
  }

  /** Starts the context when it is needed. Without a user's action browsers refuse — the next one tries again. */
  function wake(): void {
    if (!required || disposed || !element) return;
    if (!context) {
      if (globalThis.navigator?.userActivation?.hasBeenActive === false) return;
      context = createContext();
    }
    if (!context) return;
    if (context.state === 'running') connect();
    else void context.resume().then(connect, () => undefined);
  }

  return {
    supported: typeof AudioContext === 'function',
    apply(next) {
      settings = next;
      graph?.apply(next);
    },
    require() {
      required = true;
      wake();
    },
    readSpectrum(levels) {
      if (!graph || !element || element.paused) return false;
      const { analyser } = graph;
      if (bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(bins);
      for (let index = 0; index < levels.length; index += 1) {
        const bin = Math.floor(SPECTRUM.firstBin * SPECTRUM.ratio ** (index / levels.length));
        levels[index] = (bins[bin] ?? 0) / 255;
      }
      return true;
    },

    attach(next) {
      element = next;
      next.volume = volume;
    },
    wake,
    setVolume(next) {
      volume = next;
      if (graph) graph.setVolume(next);
      else if (element) element.volume = next;
    },
    detach() {
      disposed = true;
      element = null;
      graph = null;
      if (context && context.state !== 'closed') void context.close();
    },
  };
}

const systemContext = () => (typeof AudioContext === 'function' ? new AudioContext() : null);

function buildGraph(context: AudioContext, element: HTMLMediaElement): Graph {
  const gain = (value = 0) => new GainNode(context, { gain: value });
  const pre = gain(1);
  const bands = EQUALIZER_BANDS_HZ.map((frequency, index) => {
    const type = index === 0 ? 'lowshelf' : index === EQUALIZER_BANDS_HZ.length - 1 ? 'highshelf' : 'peaking';
    return new BiquadFilterNode(context, { type, frequency, Q: 0.8, gain: 0 });
  });
  const highPass = new BiquadFilterNode(context, { type: 'highpass', frequency: 15 });
  const lowPass = new BiquadFilterNode(context, { type: 'lowpass', frequency: 21_000 });
  const direct = gain(1);
  const delay = new DelayNode(context, { maxDelayTime: 1, delayTime: 0.32 });
  const feedback = gain();
  const wet = gain();
  const reverb = new ConvolverNode(context);
  const space = gain();
  const wave = new OscillatorNode(context, { frequency: WAVE_HZ });
  const lowPassWave = gain();
  const delayWave = gain();
  const limiter = new DynamicsCompressorNode(context, { threshold: -4, knee: 4, ratio: 12 });
  const analyser = new AnalyserNode(context, { fftSize: 2048 });
  const out = gain(1);

  let end: AudioNode = context.createMediaElementSource(element).connect(pre);
  for (const node of [...bands, highPass, lowPass]) end = end.connect(node);
  lowPass.connect(direct).connect(limiter);
  lowPass.connect(delay).connect(wet).connect(limiter);
  delay.connect(feedback).connect(delay);
  lowPass.connect(reverb).connect(space).connect(limiter);
  limiter.connect(analyser).connect(out).connect(context.destination);
  wave.connect(lowPassWave).connect(lowPass.frequency);
  wave.connect(delayWave).connect(delay.delayTime);
  wave.start();

  const turn = (param: AudioParam, value: number) => param.setTargetAtTime(value, context.currentTime, GLIDE_SECONDS);
  let release: ReturnType<typeof setTimeout> | undefined;
  let impulse: AudioBuffer | null = null;

  return {
    analyser,
    setVolume: (volume) => turn(out.gain, volume),
    apply(settings) {
      turn(pre.gain, settings.preGain);
      bands.forEach((band, index) => turn(band.gain, settings.bandGainsDb[index] ?? 0));
      turn(highPass.frequency, settings.highPassHz);
      turn(lowPass.frequency, settings.lowPassHz);
      turn(direct.gain, settings.directGain);
      turn(delay.delayTime, settings.delaySeconds);
      turn(feedback.gain, settings.feedbackGain);
      turn(wet.gain, settings.wetGain);
      turn(space.gain, settings.spaceGain);
      turn(lowPassWave.gain, settings.lowPassWaveHz);
      turn(delayWave.gain, settings.delayWaveSeconds);
      clearTimeout(release);
      if (settings.spaceGain > 0) {
        impulse ??= createImpulse(context);
        if (reverb.buffer !== impulse) reverb.buffer = impulse;
      } else if (reverb.buffer) {
        release = setTimeout(() => (reverb.buffer = null), REVERB_RELEASE_MS);
      }
    },
  };
}

/** The echo of an imaginary room: stereo noise that dies away. */
function createImpulse(context: AudioContext): AudioBuffer {
  const length = context.sampleRate * REVERB_SECONDS;
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: context.sampleRate });
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) samples[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3;
  }
  return buffer;
}
