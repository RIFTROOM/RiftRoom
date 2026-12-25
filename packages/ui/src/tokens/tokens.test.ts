// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseOklch, type Oklch } from './contrast';
import { durations, easings } from '../motion/tokens';
import { contrastRequirements, semanticColorTokens } from './index';

const tokensCss = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const themeCss = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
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

const colour = (name: string): Oklch => parseOklch(resolveToken(name));
const ratio = (fg: string, bg: string) => contrastRatio(colour(fg), colour(bg));

describe('contrast helper', () => {
  it('matches the WCAG reference values for white and black', () => {
    expect(contrastRatio(parseOklch('oklch(1 0 0)'), parseOklch('oklch(0 0 0)'))).toBeCloseTo(21, 1);
    expect(contrastRatio(parseOklch('oklch(0.5 0 0)'), parseOklch('oklch(0.5 0 0)'))).toBeCloseTo(1, 5);
  });
});

describe('semantic colour tokens (DESIGN §2.1–2.2, WCAG 2.2 AA)', () => {
  it.each([
    ['--foreground', '--background'],
    ['--foreground', '--surface-1'],
    ['--muted-foreground', '--surface-1'],
    ['--muted-foreground', '--background'],
    ['--primary', '--background'],
    ['--primary', '--surface-1'],
    ['--primary-foreground', '--primary'],
    ['--destructive-foreground', '--destructive'],
    ['--signal', '--background'],
    ['--signal', '--surface-1'],
    ['--signal-foreground', '--signal'],
    ['--signal-muted-foreground', '--signal-muted'],
    ['--secondary-foreground', '--secondary'],
    ['--accent-foreground', '--accent'],
    ['--popover-foreground', '--popover'],
    ['--muted-foreground', '--popover'],
  ])('text %s on %s is at least 4.5:1', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['--border-strong', '--background'],
    ['--border-strong', '--surface-1'],
    ['--border-strong', '--surface-2'],
    ['--ring', '--background'],
    ['--ring', '--surface-1'],
    ['--ring', '--surface-2'],
  ])('non-text UI %s on %s is at least 3:1 (WCAG 1.4.11)', (fg, bg) => {
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(3);
  });

  it('keeps surfaces ordered from darkest to lightest', () => {
    const lightness = ['--background', '--surface-1', '--surface-2', '--surface-3'].map((t) => colour(t).l);
    expect(lightness.toSorted((a, b) => a - b)).toEqual(lightness);
  });
});

describe('token metadata ("@riftroom/ui/tokens")', () => {
  it('lists only tokens that exist in tokens.css', () => {
    for (const { name } of semanticColorTokens) expect(() => resolveToken(name), name).not.toThrow();
  });

  it('documents contrast requirements that actually hold', () => {
    for (const { fg, bg, min } of contrastRequirements) expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
  });
});

describe('owner decisions (DESIGN §9)', () => {
  it('D-15: every UI colour token is a neutral grey (chroma ≤ 0.01) — no cyan, blue or purple accents', () => {
    const status = new Set(['--danger', '--success', '--warning']);
    for (const { name } of semanticColorTokens) {
      if (status.has(name)) continue;
      expect(colour(name).c, name).toBeLessThanOrEqual(0.01);
    }
  });

  it('D-15: graphite scale — background #0B0B0D, sidebar a step above, surfaces above that', () => {
    expect(resolveToken('--background')).toBe('oklch(0.151 0.004 286)');
    expect(resolveToken('--stage')).toBe(resolveToken('--background'));
    const order = ['--background', '--sidebar', '--surface-1', '--surface-2', '--surface-3'].map((t) => colour(t).l);
    expect(order.toSorted((a, b) => a - b)).toEqual(order);
  });

  it('D-13 B: the main action is the white accent with ink text; focus and active states are white, not colour', () => {
    expect(resolveToken('--primary')).toBe('oklch(1 0 0)');
    expect(colour('--primary-foreground').l).toBeLessThan(0.2);
    expect(colour('--signal').l).toBeGreaterThan(0.9);
    expect(resolveToken('--ring')).toBe(resolveToken('--signal'));
  });

  it('no glass, no glow: the Stage 4 PR D2.5 panel tokens are gone', () => {
    expect(declarations.has('--glass')).toBe(false);
    expect(globalsCss).not.toContain('glass-surface');
    expect(globalsCss).not.toContain('backdrop-filter');
  });
});

describe('D-17: the floating widgets of the Music page', () => {
  const musicCss = readFileSync(new URL('./music.css', import.meta.url), 'utf8');
  const own = new Set([...musicCss.matchAll(/^\s*(--music-[\w-]+):/gm)].map((match) => match[1]));

  it('are the only translucent surfaces, with tokens of their own: neither the scale nor the shared theme knows them', () => {
    expect([...declarations.keys()].filter((name) => name.startsWith('--music'))).toEqual([]);
    expect(themeCss).not.toContain('--music');
  });

  it('every colour the utilities use is defined', () => {
    const refs = [...musicCss.matchAll(/--color-music-[\w-]+:\s*var\((--[\w-]+)\)/g)].map((match) => match[1]);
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
