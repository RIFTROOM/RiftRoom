// "@riftroom/ui/tokens" — framework-free token metadata and WCAG helpers (used by Storybook foundations).
export { blend, contrastOn, contrastRatio, oklchToLinearSrgb, parseColor, parseOklch, relativeLuminance, type Oklch, type Rgba } from './contrast';

export interface ColorTokenInfo {
  /** CSS custom property, e.g. "--primary". */
  name: `--${string}`;
  /** Tailwind colour name, e.g. "primary" (bg-primary, text-primary). */
  utility: string;
  /** What the token is for (DESIGN §2.1). */
  role: string;
}

/** Semantic colour tokens in display order. Primitives (--rr-*) are deliberately not listed. */
export const semanticColorTokens: readonly ColorTokenInfo[] = [
  { name: '--background', utility: 'background', role: 'Непрозорий майже чорний: під діалогом, навколо фокуса' },
  { name: '--surface-1', utility: 'surface-1', role: 'Напівпрозора темна панель на фоні: пост, розмова (D-18)' },
  { name: '--surface-2', utility: 'surface-2', role: 'Блок у панелі, поле — світліший за те, на чому лежить' },
  { name: '--surface-3', utility: 'surface-3', role: 'Hover / активні рядки' },
  { name: '--border', utility: 'border', role: 'Межі віджетів' },
  { name: '--border-strong', utility: 'border-strong', role: 'Межі полів (≥ 3:1, WCAG 1.4.11)' },
  { name: '--foreground', utility: 'foreground', role: 'Основний текст' },
  { name: '--muted-foreground', utility: 'muted-foreground', role: 'Вторинний текст' },
  { name: '--subtle-foreground', utility: 'subtle-foreground', role: 'Третинне: іконки, великий текст, disabled (≥ 3:1)' },
  { name: '--primary', utility: 'primary', role: 'Основна дія — світла заливка (D-13 B)' },
  { name: '--primary-foreground', utility: 'primary-foreground', role: 'Текст на primary' },
  { name: '--signal', utility: 'signal', role: 'Білий сигнал (D-15): фокус, активні / вибрані стани' },
  { name: '--signal-foreground', utility: 'signal-foreground', role: 'Текст / іконка на signal' },
  { name: '--signal-muted', utility: 'signal-muted', role: 'Лічильники, тихі індикатори' },
  { name: '--signal-muted-foreground', utility: 'signal-muted-foreground', role: 'Текст на signal-muted' },
  { name: '--danger', utility: 'danger', role: 'Помилки (приглушено, не неон)' },
  { name: '--success', utility: 'success', role: 'Успіх' },
  { name: '--warning', utility: 'warning', role: 'Попередження' },
];

/**
 * Text and what it lies on, from the bottom up; all must meet WCAG 2.2 AA (mirrors tokens.test.ts). `page` — the brightest
 * the AppBackdrop can be: everything translucent is checked over it.
 */
export type Ground = 'page' | `--${string}`;

export const contrastRequirements: readonly { fg: `--${string}`; on: readonly [Ground, ...Ground[]]; min: 3 | 4.5 }[] = [
  { fg: '--foreground', on: ['page'], min: 4.5 },
  { fg: '--muted-foreground', on: ['page'], min: 4.5 },
  { fg: '--foreground', on: ['page', '--surface-1'], min: 4.5 },
  { fg: '--muted-foreground', on: ['page', '--surface-1'], min: 4.5 },
  { fg: '--muted-foreground', on: ['page', '--surface-1', '--surface-2'], min: 4.5 },
  { fg: '--muted-foreground', on: ['page', '--surface-1', '--surface-3'], min: 4.5 },
  { fg: '--foreground', on: ['page', '--surface-3'], min: 4.5 },
  { fg: '--foreground', on: ['page', '--surface-1', '--surface-2', '--surface-3'], min: 4.5 },
  { fg: '--subtle-foreground', on: ['page', '--surface-1'], min: 3 },
  { fg: '--subtle-foreground', on: ['page', '--surface-1', '--surface-2'], min: 3 },
  { fg: '--signal', on: ['page', '--surface-1', '--surface-2'], min: 4.5 },
  { fg: '--signal-muted-foreground', on: ['page', '--surface-1', '--surface-3', '--signal-muted'], min: 4.5 },
  { fg: '--danger', on: ['page', '--surface-1'], min: 4.5 },
  { fg: '--border-strong', on: ['page', '--surface-1'], min: 3 },
  { fg: '--border-strong', on: ['page', '--surface-1', '--surface-2'], min: 3 },
  { fg: '--ring', on: ['page'], min: 3 },
  { fg: '--ring', on: ['page', '--surface-1', '--surface-2'], min: 3 },
  { fg: '--popover-foreground', on: ['--popover'], min: 4.5 },
  { fg: '--muted-foreground', on: ['--popover'], min: 4.5 },
  { fg: '--subtle-foreground', on: ['--popover'], min: 3 },
  { fg: '--accent-foreground', on: ['--popover', '--accent'], min: 4.5 },
  { fg: '--primary', on: ['page'], min: 4.5 },
  { fg: '--primary-foreground', on: ['--primary'], min: 4.5 },
  { fg: '--signal-foreground', on: ['--signal'], min: 4.5 },
  { fg: '--destructive-foreground', on: ['--destructive'], min: 4.5 },
];
