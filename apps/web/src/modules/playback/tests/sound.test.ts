import { describe, expect, it, vi } from 'vitest';
import { bandValue, compensationDb, DEFAULT_SOUND, isNeutral, parseSound, presetOf, PRESETS, SOUND_EFFECTS, soundGraphOf } from '../domain/sound';
import type { SoundProcessor } from '../application/ports/sound-processor.port';
import { createSoundController, NO_SOUND_PROCESSOR } from '../application/sound-controller';
import { createSoundSettingsStorage } from '../infrastructure/sound-settings-storage';

describe('sound settings', () => {
  it('a band moves in half-decibel steps within ±12 dB', () => {
    expect([3.3, -0.1, 40, -40].map(bandValue)).toEqual([3.5, 0, 12, -12]);
    expect(Object.is(bandValue(-0.1), 0)).toBe(true);
    expect(bandValue(Number.NaN)).toBeNull();
  });

  it('knows a preset by its bands', () => {
    expect(presetOf(PRESETS.vocal)).toBe('vocal');
    expect(presetOf([1, 0, 0, 0, 0, 0])).toBeNull();
  });

  it('raised bands are paid for with the level, so nothing clips', () => {
    expect(compensationDb({ enabled: true, bands: [6, -3, 0, 0, 0, 0] })).toBe(-6);
    expect(Object.is(compensationDb({ enabled: true, bands: [-6, 0, 0, 0, 0, 0] }), 0)).toBe(true);
    expect(soundGraphOf({ ...DEFAULT_SOUND, bands: [6, 0, 0, 0, 0, 0] }).preGain).toBeCloseTo(0.501, 3);
  });

  it('switched off is as recorded, whatever is set', () => {
    const off = soundGraphOf({ enabled: false, bands: PRESETS['deep-bass'], effect: 'telephone', amount: 100 });
    expect(off).toEqual(soundGraphOf(DEFAULT_SOUND));
    expect(off).toMatchObject({ preGain: 1, directGain: 1, wetGain: 0, spaceGain: 0, highPassHz: 15, lowPassHz: 21_000 });
    expect(isNeutral({ ...DEFAULT_SOUND, enabled: false, effect: 'echo' })).toBe(true);
    expect(isNeutral({ ...DEFAULT_SOUND, effect: 'echo' })).toBe(false);
  });

  it('every effect changes the sound more the stronger it is, and not at all at 0 %', () => {
    const none = soundGraphOf(DEFAULT_SOUND);
    for (const effect of SOUND_EFFECTS.filter((id) => id !== 'none')) {
      const of = (amount: number) => soundGraphOf({ ...DEFAULT_SOUND, effect, amount });
      expect(of(0), effect).toMatchObject({ directGain: 1, wetGain: 0, spaceGain: 0, lowPassHz: none.lowPassHz, lowPassWaveHz: 0, delayWaveSeconds: 0 });
      expect(of(100), effect).not.toEqual(of(50));
    }
    expect(soundGraphOf({ ...DEFAULT_SOUND, effect: 'underwater', amount: 100 }).lowPassHz).toBeCloseTo(460);
  });

  it('reads saved settings back and replaces whatever is not one', () => {
    const saved = { enabled: false, bands: [1, 2, 3, 4, 5, 6], effect: 'echo', amount: 30 };
    expect(parseSound(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(parseSound({ enabled: 'yes', bands: [1, 2], effect: 'boom', amount: null })).toEqual(DEFAULT_SOUND);
    expect(parseSound({ ...saved, bands: [99, '1', 0, 0, 0, 0], amount: 400 })).toEqual({ ...saved, bands: DEFAULT_SOUND.bands, amount: 100 });
    for (const nothing of [null, undefined, 1, 'x', []]) expect(parseSound(nothing)).toEqual(DEFAULT_SOUND);
  });
});

function setup(saved?: string) {
  const values = new Map(saved === undefined ? [] : [['sound', saved]]);
  const storage = createSoundSettingsStorage({ get: (key) => values.get(key) ?? null, set: (key, value) => void values.set(key, value) });
  const processor = { supported: true, apply: vi.fn(), require: vi.fn(), readSpectrum: vi.fn(() => true) } satisfies SoundProcessor;
  return { sound: createSoundController(processor, storage), processor, values };
}

describe('SoundPort', () => {

  it('does not ask for the audio graph until something needs it', () => {
    const { sound, processor } = setup();
    expect(sound.getState()).toMatchObject({ preset: 'flat', effect: 'none', supported: true });
    expect(processor.require).not.toHaveBeenCalled();
    sound.activate();
    expect(processor.require).toHaveBeenCalledTimes(1);
  });

  it('hands every change on at once, saves it and finds it again', () => {
    const { sound, processor, values } = setup();
    const heard = vi.fn();
    sound.subscribe(heard);
    sound.setBand(0, 6);
    expect(sound.getState()).toMatchObject({ bands: [6, 0, 0, 0, 0, 0], preset: null, compensationDb: -6 });
    expect(processor.apply).toHaveBeenLastCalledWith(expect.objectContaining({ bandGainsDb: [6, 0, 0, 0, 0, 0] }));
    expect(processor.require).toHaveBeenCalledTimes(1);
    sound.setBand(0, 6.1); // the same step
    sound.setBand(9, 1); // no such band
    expect(heard).toHaveBeenCalledTimes(1);
    sound.setPreset('vocal');
    sound.setEffect('echo');
    sound.setAmount(30.4);
    sound.setEnabled(false);
    const { sound: later, processor: next } = setup(values.get('sound'));
    expect(later.getState()).toEqual(sound.getState());
    expect(later.getState()).toMatchObject({ preset: 'vocal', effect: 'echo', amount: 30, enabled: false });
    expect(next.require).not.toHaveBeenCalled(); // switched off: nothing to process
    later.reset();
    expect(later.getState()).toMatchObject({ preset: 'flat', effect: 'none', amount: 65, enabled: true });
  });

  it('broken saved settings are the default ones; without Web Audio the settings still work', () => {
    expect(setup('{').sound.getState().preset).toBe('flat');
    const sound = createSoundController(NO_SOUND_PROCESSOR, { load: () => null, save: () => undefined });
    sound.setEffect('reverb');
    expect(sound.getState()).toMatchObject({ effect: 'reverb', supported: false });
    expect(sound.readSpectrum(new Float32Array(4))).toBe(false);
  });
});
