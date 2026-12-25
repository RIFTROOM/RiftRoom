import { EQUALIZER_BANDS_HZ, type SoundPort, type SoundState } from '../../playback';

const START: SoundState = { enabled: true, bands: EQUALIZER_BANDS_HZ.map(() => 0), effect: 'none', amount: 65, preset: 'flat', compensationDb: 0, supported: true };

/** Stands in for the sound of the player: remembers what it was told. The real one has tests of its own in Playback. */
export function createFakeSound(): SoundPort & { readonly activated: () => boolean } {
  let state = START;
  let active = false;
  const listeners = new Set<() => void>();
  const set = (change: Partial<SoundState>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
  };
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    setBand: (index, value) => set({ bands: state.bands.map((band, at) => (at === index ? value : band)), preset: null, compensationDb: 0 - Math.max(0, value) }),
    setPreset: (preset) => set({ preset }),
    setEffect: (effect) => set({ effect }),
    setAmount: (amount) => set({ amount }),
    setEnabled: (enabled) => set({ enabled }),
    reset: () => set(START),
    activate: () => void (active = true),
    readSpectrum: () => false,
    activated: () => active,
  };
}
