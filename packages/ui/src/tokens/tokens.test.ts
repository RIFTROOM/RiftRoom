// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, oklchToLinearSrgb, parseOklch, type Oklch } from './contrast';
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

// CSS composites in gamma-encoded sRGB; WCAG luminance is computed from the result.
const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminanceOf = (rgb: number[]) => 0.2126 * (rgb[0] as number) + 0.7152 * (rgb[1] as number) + 0.0722 * (rgb[2] as number);
const linear = (name: string) => oklchToLinearSrgb(colour(name)).map((c) => Math.min(1, Math.max(0, c)));

const glassOver = (behind: string) => {
  const alpha = Number.parseFloat(resolveToken('--rr-glass-opacity')) / 100;
  const glass = linear('--surface-1').map(encode);
  return linear(behind)
    .map(encode)
    .map((b, i) => decode(alpha * (glass[i] as number) + (1 - alpha) * b));
};
const contrastOn = (fg: string, behind: string) => {
  const a = luminanceOf(linear(fg));
  const b = luminanceOf(glassOver(behind));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
};

describe('soft focus of the Rift background (fix/mvp-rift-background-blur)', () => {
  it('is a small blur (3–5 px): the tunnel stays readable, never a smudge', () => {
    expect(resolveToken('--rift-background-blur')).toMatch(/^\d+(\.\d+)?px$/);
    const px = Number.parseFloat(resolveToken('--rift-background-blur'));
    expect(px).toBeGreaterThanOrEqual(3);
    expect(px).toBeLessThanOrEqual(5);
  });
});

describe('dark glass over the Infinite Rift (Stage 4 PR D2.5)', () => {
  it.each(['--rift-glow', '--rift-core'])('text keeps WCAG AA on glass even over the brightest Rift light (%s), unblurred', (behind) => {
    expect(contrastOn('--foreground', behind)).toBeGreaterThanOrEqual(4.5);
    if (behind === '--rift-glow') expect(contrastOn('--muted-foreground', behind)).toBeGreaterThanOrEqual(4.5);
  });

  it('glass is defined from surface-1 and the foreground, not from raw colours', () => {
    expect(declarations.get('--glass')).toContain('var(--surface-1)');
    expect(declarations.get('--glass-border')).toContain('var(--foreground)');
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
  it('D-2 C: app background and empty Stage are pure black', () => {
    expect(resolveToken('--background')).toBe('oklch(0 0 0)');
    expect(resolveToken('--stage')).toBe('oklch(0 0 0)');
  });

  it('D-13 B: the main action is light, cyan is reserved for signal states and the Rift', () => {
    expect(colour('--primary').c).toBeLessThan(0.02);
    expect(colour('--primary').l).toBeGreaterThan(0.9);
    expect(colour('--signal').h).toBe(200);
    expect(resolveToken('--ring')).toBe(resolveToken('--signal'));
    expect(resolveToken('--rift-glow')).toBe(resolveToken('--signal'));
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
