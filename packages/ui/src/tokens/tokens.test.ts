// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COVER_BRIGHTNESS_LIMIT } from '../components/shell/backdrop';
import { blend, contrastOn, contrastRatio, parseColor, parseOklch, type Rgba } from './contrast';
import { durations, easings } from '../motion/tokens';
import { contrastRequirements, semanticColorTokens, type Ground } from './index';

const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const themeCss = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
const glassCss = readFileSync(new URL('./glass.css', import.meta.url), 'utf8');
const globalsCss = readFileSync(new URL('../styles/globals.css', import.meta.url), 'utf8');

const declarations = new Map(
  [...tokensCss.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1] as string, (m[2] as string).trim()]),
);

/** Follows var(--x) chains down to a literal value. */
function resolveToken(name: string, seen = new Set<string>()): string {
  if (seen.has(name)) throw new Error(`Cycle in token ${name}`);
  seen.add(name);
  const value = declarations.get(name);
  if (value === undefined) throw new Error(`Token ${name} is not defined in tokens.css`);
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  return ref ? resolveToken(ref[1] as string, seen) : value;
}

const colour = (name: string): Rgba => parseColor(resolveToken(name));

const grey = (level: number, a = 1): Rgba => ({ r: level, g: level, b: level, a });
/** The brightest cover AppBackdrop lets through, under its two dark layers (28 % and 24 % of almost black). */
const PAGE = blend(grey(0.045, 0.24), blend(grey(0.048, 0.28), grey(COVER_BRIGHTNESS_LIMIT)));
const ground = (name: Ground): Rgba => (name === 'page' ? PAGE : colour(name));
/** How light a neutral colour looks on the page. */
const lightness = (layers: readonly Ground[]) => layers.map(ground).reduce((under, layer) => blend(layer, under)).g;

describe('contrast helper', () => {
  it('matches the WCAG reference values for white and black', () => {
    expect(contrastRatio(parseOklch('oklch(1 0 0)'), parseOklch('oklch(0 0 0)'))).toBeCloseTo(21, 1);
    expect(contrastRatio(parseOklch('oklch(0.5 0 0)'), parseOklch('oklch(0.5 0 0)'))).toBeCloseTo(1, 5);
  });
});

describe('semantic colour tokens (DESIGN §2.1–2.2, WCAG 2.2 AA)', () => {
  it.each(contrastRequirements.map(({ fg, on, min }) => [fg, on.join(' < '), min, on] as const))('%s on %s is at least %s:1', (fg, _name, min, on) => {
    expect(contrastOn(colour(fg), on.map(ground))).toBeGreaterThanOrEqual(min);
  });

  it('a panel is darker than the page; every block inside is lighter than what it lies on', () => {
    expect(lightness(['page', '--surface-1'])).toBeLessThan(lightness(['page']));
    expect(lightness(['page', '--surface-1', '--surface-2'])).toBeGreaterThan(lightness(['page', '--surface-1']));
    expect(lightness(['page', '--surface-1', '--surface-3'])).toBeGreaterThan(lightness(['page', '--surface-1', '--surface-2']));
  });
});

describe('token metadata ("@riftroom/ui/tokens")', () => {
  it('lists only tokens that exist in tokens.css', () => {
    for (const { name } of semanticColorTokens) expect(() => resolveToken(name), name).not.toThrow();
  });

});

describe('owner decisions (DESIGN §9)', () => {
  it('D-15: every UI colour token is a neutral grey — no cyan, blue or purple accents: the colour comes from the cover', () => {
    const status = new Set(['--danger', '--success', '--warning']);
    for (const { name } of semanticColorTokens) {
      if (status.has(name)) continue;
      const { r, g, b } = colour(name);
      expect(Math.max(r, g, b) - Math.min(r, g, b), name).toBeLessThanOrEqual(0.02);
    }
  });

  it('D-18: pages have no background of their own; the surfaces on them are translucent, menus are not', () => {
    for (const name of ['--surface-1', '--surface-2', '--surface-3', '--border']) expect(colour(name).a, name).toBeLessThan(1);
    expect(colour('--popover').a).toBe(1);
    expect(globalsCss).toMatch(/@apply bg-\(--app-base\)/);
  });

  it('D-13 B: the main action is the white accent with ink text; focus and active states are white, not colour', () => {
    expect(resolveToken('--primary')).toBe('oklch(1 0 0)');
    expect(colour('--primary-foreground').g).toBeLessThan(0.2);
    expect(colour('--signal').g).toBeGreaterThan(0.9);
    expect(resolveToken('--ring')).toBe(resolveToken('--signal'));
  });

});

describe('D-18: the glass of the floating widgets', () => {
  const own = new Set([...glassCss.matchAll(/^\s*(--glass-[\w-]+):/gm)].map((match) => match[1]));

  it('has tokens of its own, next to the semantic ones', () => {
    expect([...declarations.keys()].filter((name) => name.startsWith('--glass'))).toEqual([]);
    expect(themeCss).not.toContain('--glass');
  });

  it('every colour the utilities use is defined', () => {
    const refs = [...glassCss.matchAll(/--color-glass-[\w-]+:\s*var\((--[\w-]+)\)/g)].map((match) => match[1]);
    expect(refs.length).toBeGreaterThan(10);
    for (const ref of refs) expect(own.has(ref), ref).toBe(true);
  });
});

describe('Tailwind theme', () => {
  it('disables the default Tailwind palette', () => {
    expect(themeCss).toMatch(/--color-\*:\s*initial;/);
  });

  it('maps every theme colour to a token defined in tokens.css', () => {
    const refs = [...themeCss.matchAll(/--color-[\w-]+:\s*var\((--[\w-]+)\)/g)].map((m) => m[1] as string);
    expect(refs.length).toBeGreaterThan(20);
    for (const ref of refs) expect(() => resolveToken(ref), ref).not.toThrow();
  });
});

const ms = (name: string) => Number(resolveToken(name).replace('ms', '')) / 1000;
const bezier = (name: string) => resolveToken(name).match(/[\d.]+/g)?.map(Number);

describe('motion tokens', () => {
  it('keeps the JS mirror equal to the CSS tokens', () => {
    expect(durations).toEqual({ fast: ms('--rr-duration-fast'), base: ms('--rr-duration-base'), layout: ms('--rr-duration-layout') });
    expect([...easings.out]).toEqual(bezier('--rr-ease-out'));
    expect([...easings.inOut]).toEqual(bezier('--rr-ease-in-out'));
  });

  it('removes overlay enter / exit keyframes under prefers-reduced-motion (instant change, DESIGN §2.5)', () => {
    const reduced = globalsCss.slice(globalsCss.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\[class\*='animate-in'\],\s*\[class\*='animate-out'\]\s*\{\s*animation-name: none !important;/);
  });

  it('D-3 B: loads Inter with the opsz axis and lets large sizes use the Display cut', () => {
    expect(globalsCss).toMatch(/@import '@fontsource-variable\/inter\/opsz\.css';/);
    expect(globalsCss).toMatch(/font-optical-sizing: auto;/);
  });

  it('keeps layout moves within the 280–360 ms range from DESIGN §2.5', () => {
    expect(durations.layout).toBeGreaterThanOrEqual(0.28);
    expect(durations.layout).toBeLessThanOrEqual(0.36);
  });
});
