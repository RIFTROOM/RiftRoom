import { createStore } from 'zustand/vanilla';
import { bandValue, compensationDb, DEFAULT_SOUND, isNeutral, parseSound, percent, presetOf, PRESETS, soundGraphOf, type SoundSettings } from '../domain/sound';
import type { SoundPort, SoundState } from './ports/sound.port';
import type { SoundProcessor, SoundSettingsStorage } from './ports/sound-processor.port';

/** The demo and browsers without Web Audio: the settings can be tried, there is nothing to process. */
export const NO_SOUND_PROCESSOR: SoundProcessor = { supported: false, apply: () => undefined, require: () => undefined, readSpectrum: () => false };

/** Keeps the settings, saves them on this device and hands their graph to the processor. */
export function createSoundController(processor: SoundProcessor, storage: SoundSettingsStorage): SoundPort {
  const stateOf = (settings: SoundSettings): SoundState => ({
    ...settings,
    preset: presetOf(settings.bands),
    compensationDb: compensationDb(settings),
    supported: processor.supported,
  });
  const store = createStore<SoundState>(() => stateOf(parseSound(storage.load())));

  function hand(settings: SoundSettings): void {
    processor.apply(soundGraphOf(settings));
    if (!isNeutral(settings)) processor.require();
  }
  hand(store.getState());

  function change(part: Partial<SoundSettings>): void {
    const { enabled, bands, effect, amount } = { ...store.getState(), ...part };
    const settings = { enabled, bands, effect, amount };
    store.setState(stateOf(settings));
    storage.save(settings);
    hand(settings);
  }

  return {
    getState: store.getState,
    subscribe: (listener) => store.subscribe(listener),
    setBand(index, valueDb) {
      const { bands } = store.getState();
      const value = bandValue(valueDb);
      if (value !== null && index in bands && bands[index] !== value) change({ bands: bands.with(index, value) });
    },
    setPreset: (preset) => change({ bands: PRESETS[preset] }),
    setEffect: (effect) => change({ effect }),
    setAmount: (amount) => Number.isFinite(amount) && change({ amount: percent(amount) }),
    setEnabled: (enabled) => change({ enabled }),
    reset: () => change(DEFAULT_SOUND),
    activate: () => processor.require(),
    readSpectrum: (levels) => processor.readSpectrum(levels),
  };
}
