import { describe, expect, it } from 'vitest';
import {
  DISPLAY_NAME_MAX_LENGTH,
  HANDLE_MAX_LENGTH,
  InvalidDisplayNameError,
  InvalidHandleError,
  RESERVED_HANDLES,
  normalizeDisplayName,
  normalizeHandle,
} from '../domain/profile.js';

describe('normalizeHandle (P-6: Latin ASCII, one canonical form)', () => {
  it('lower-cases and trims, so every letter case of a handle is one handle', () => {
    expect(normalizeHandle('  Anna_K42 ')).toBe('anna_k42');
    expect(normalizeHandle('ANNA_K42')).toBe(normalizeHandle('anna_k42'));
    expect(normalizeHandle('aNnA_k42')).toBe('anna_k42');
  });

  it('accepts 3 to 30 characters', () => {
    expect(normalizeHandle('abc')).toBe('abc');
    expect(normalizeHandle(`a${'b'.repeat(HANDLE_MAX_LENGTH - 1)}`)).toHaveLength(HANDLE_MAX_LENGTH);
    expect(() => normalizeHandle('ab')).toThrow(InvalidHandleError);
    expect(() => normalizeHandle(`a${'b'.repeat(HANDLE_MAX_LENGTH)}`)).toThrow(InvalidHandleError);
  });

  it.each([
    ['Cyrillic', 'анна'],
    ['Cyrillic look-alike of Latin (а, о, е)', 'аnnа'],
    ['mixed Latin and Cyrillic', 'annaк'],
    ['accented Latin', 'annà'],
    ['full-width Latin', 'ａｎｎａ'],
    ['the Kelvin sign that lower-cases to k', 'anna\u212A'],
    ['dotted capital I that lower-cases to i + dot', 'Ianna\u0130'],
    ['a zero-width space', 'an\u200Bna'],
    ['an emoji', 'anna🎧'],
  ])('rejects non-ASCII input instead of folding it: %s', (_case, raw) => {
    expect(() => normalizeHandle(raw)).toThrow(InvalidHandleError);
  });

  it.each([
    ['a leading digit', '1anna'],
    ['a leading underscore', '_anna'],
    ['a trailing underscore', 'anna_'],
    ['two underscores in a row', 'an__na'],
    ['a dot', 'anna.k'],
    ['a hyphen', 'anna-k'],
    ['an inner space', 'anna k'],
    ['an @ prefix', '@anna'],
    ['nothing', ''],
  ])('rejects %s', (_case, raw) => {
    expect(() => normalizeHandle(raw)).toThrow(InvalidHandleError);
  });

  it('rejects reserved handles in any letter case', () => {
    for (const reserved of RESERVED_HANDLES) {
      if (reserved.length < 3) continue;
      expect(() => normalizeHandle(reserved.toUpperCase())).toThrow(InvalidHandleError);
    }
    expect(() => normalizeHandle('RiftRoom')).toThrow(InvalidHandleError);
  });

  it('every reserved handle is itself canonical (or too short to be one)', () => {
    for (const reserved of RESERVED_HANDLES) expect(reserved).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
  });

  it('never puts the input into the error', () => {
    const error = (() => {
      try {
        normalizeHandle('marker-7f3a-анна');
      } catch (caught) {
        return caught as Error;
      }
    })();
    expect(error).toBeInstanceOf(InvalidHandleError);
    expect(JSON.stringify({ ...error, message: error!.message })).not.toContain('marker');
  });
});

describe('normalizeDisplayName (Unicode, Ukrainian included)', () => {
  it('keeps Ukrainian letters, the apostrophe and emoji', () => {
    expect(normalizeDisplayName('Ґанна Їжакевич')).toBe('Ґанна Їжакевич');
    expect(normalizeDisplayName("Обʼєднана Сім'я")).toBe("Обʼєднана Сім'я");
    expect(normalizeDisplayName('DJ Рифт 🎧')).toBe('DJ Рифт 🎧');
    expect(normalizeDisplayName('👩\u200D💻 Оля')).toBe('👩\u200D💻 Оля');
  });

  it('normalises to NFC: a letter typed as base + combining mark equals the precomposed letter', () => {
    const decomposed = 'Андріи\u0306'; // и + COMBINING BREVE
    expect(normalizeDisplayName(decomposed)).toBe('Андрій');
    expect(normalizeDisplayName(decomposed)).toBe(normalizeDisplayName('Андрій'));
  });

  it('trims and collapses inner whitespace runs (tabs, no-break spaces, line separators, BOM) to one space', () => {
    expect(normalizeDisplayName(' \tОлена \u00A0  Пчілка\n')).toBe('Олена Пчілка');
    expect(normalizeDisplayName('\uFEFFОлена\u2028Пчілка\u2029')).toBe('Олена Пчілка');
  });

  it('counts characters, not UTF-16 units: 40 Ukrainian letters or emoji fit, 41 do not', () => {
    expect(normalizeDisplayName('ї'.repeat(DISPLAY_NAME_MAX_LENGTH))).toHaveLength(DISPLAY_NAME_MAX_LENGTH);
    expect([...normalizeDisplayName('🎧'.repeat(DISPLAY_NAME_MAX_LENGTH))]).toHaveLength(DISPLAY_NAME_MAX_LENGTH);
    expect(() => normalizeDisplayName('ї'.repeat(DISPLAY_NAME_MAX_LENGTH + 1))).toThrow(InvalidDisplayNameError);
    expect(() => normalizeDisplayName('я')).toThrow(InvalidDisplayNameError);
    expect(() => normalizeDisplayName('   ')).toThrow(InvalidDisplayNameError);
  });

  it.each([
    ['a right-to-left override (spoofing)', 'Anna\u202Eevil'],
    ['a right-to-left isolate', 'Anna\u2067x\u2069'],
    ['a zero-width space', 'An\u200Bna'],
    ['a word joiner', 'An\u2060na'],
    ['a control character', 'Anna\u0007'],
    ['a NUL', 'Anna\u0000'],
    ['a soft hyphen', 'An\u00ADna'],
    ['a private-use character', 'Anna\uE000'],
    ['an unassigned code point', 'Anna\u0378'],
  ])('rejects %s', (_case, raw) => {
    expect(() => normalizeDisplayName(raw)).toThrow(InvalidDisplayNameError);
  });
});
