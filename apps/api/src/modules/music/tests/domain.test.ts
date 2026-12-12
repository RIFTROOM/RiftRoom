import { describe, expect, it } from 'vitest';
import { parseRange } from '../domain/byte-range.js';
import { rightsProblems, type RightsStatement } from '../domain/rights.js';
import { normalizeSearchText, searchTerms, searchTextOf } from '../domain/search.js';

describe('parseRange (HTTP Range of one file of 1000 bytes)', () => {
  it.each([
    ['bytes=0-', 0, 999],
    ['bytes=0-99', 0, 99],
    ['bytes=500-', 500, 999],
    ['bytes=999-999', 999, 999],
    ['bytes=900-5000', 900, 999],
    ['bytes=-100', 900, 999],
    ['bytes=-5000', 0, 999],
    ['bytes= 10 - 19', 10, 19],
  ])('%s → %i–%i', (header, start, end) => {
    expect(parseRange(header, 1000)).toEqual({ kind: 'partial', range: { start, end } });
  });

  it.each([undefined, '', 'bytes=-', 'bytes=20-10', 'bytes=0-9,20-29', 'items=0-9', 'bytes=a-b', 'bytes=1-2-3', `bytes=${'9'.repeat(40)}-`])(
    '%s → the whole file',
    (header) => {
      expect(parseRange(header, 1000)).toEqual({ kind: 'whole' });
    },
  );

  it.each(['bytes=1000-', 'bytes=5000-6000', 'bytes=-0'])('%s → unsatisfiable', (header) => {
    expect(parseRange(header, 1000)).toEqual({ kind: 'unsatisfiable' });
  });
});

describe('search text', () => {
  it('ignores letter case, accents, spacing and the kind of apostrophe', () => {
    expect(normalizeSearchText('  Café   DEL Mar ')).toBe('cafe del mar');
    expect(normalizeSearchText('П’ЯТЬ')).toBe(normalizeSearchText("п'ять"));
  });

  it('keeps Ukrainian й and ї as letters of their own', () => {
    expect(normalizeSearchText('Тихий Київ')).toBe('тихий київ');
    expect(normalizeSearchText('й')).not.toBe(normalizeSearchText('и'));
  });

  it('a query is its distinct words; an empty one has none', () => {
    expect(searchTerms(' Нічний  нічний дрон ')).toEqual(['нічний', 'дрон']);
    expect(searchTerms('   ')).toEqual([]);
    expect(searchTerms(Array.from({ length: 20 }, (_, i) => `w${i}`).join(' '))).toHaveLength(8);
  });

  it('covers the title, every artist and the album', () => {
    expect(searchTextOf({ title: 'Дрон', artists: ['A', 'Б'], album: 'Альбом' })).toBe('дрон a б альбом');
  });
});

const statement = (change: { origin?: object; rights?: object; approval?: object } = {}): RightsStatement => ({
  origin: { kind: 'original_recording', tool: null, createdAt: '2026-12-01', notes: null, ...change.origin },
  rights: {
    license: 'LicenseRef-Owner',
    holder: 'Власник',
    basis: 'Власний запис.',
    termsUrl: null,
    termsCheckedAt: null,
    streamingAllowed: true,
    thirdPartyMaterial: false,
    attribution: null,
    ...change.rights,
  },
  approval: { approvedBy: 'власник', approvedAt: '2026-12-10T10:00:00Z', ...change.approval },
});

describe('rightsProblems', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const terms = { termsUrl: 'https://generator.example/terms', termsCheckedAt: '2026-12-09' };

  it('a complete statement has none', () => {
    expect(rightsProblems(statement(), now)).toEqual([]);
    expect(rightsProblems(statement({ origin: { kind: 'ai_generated', tool: 'Generator 5, paid plan' }, rights: terms }), now)).toEqual([]);
  });

  it('AI generation is not a permission: the tool, the terms and the date they were read are required', () => {
    const problems = rightsProblems(statement({ origin: { kind: 'ai_generated' } }), now).join('\n');
    expect(problems).toContain('origin.tool');
    expect(problems).toContain('rights.termsUrl');
    expect(problems).toContain('rights.termsCheckedAt');
    expect(problems).toContain('not a permission');
  });

  it.each([
    ['no right to stream', { rights: { streamingAllowed: false } }, 'streamingAllowed'],
    ["somebody else's material without a licence", { rights: { thirdPartyMaterial: true } }, 'thirdPartyMaterial'],
    ['CC BY without a credit', { rights: { license: 'CC-BY-4.0' } }, 'attribution'],
    ['a licensed file without its licence', { origin: { kind: 'licensed' } }, 'termsUrl'],
    ['an approval in the future', { approval: { approvedAt: '2027-01-01T00:00:00Z' } }, 'approvedAt'],
    ['terms read in the future', { origin: { kind: 'licensed' }, rights: { ...terms, termsCheckedAt: '2027-01-01' } }, 'termsCheckedAt'],
  ])('refuses %s', (_case, change, expected) => {
    expect(rightsProblems(statement(change), now).join('\n')).toContain(expected);
  });
});
