// "@riftroom/ui/tokens" — framework-free token metadata and WCAG helpers (used by Storybook foundations).
export { contrastRatio, oklchToLinearSrgb, parseOklch, relativeLuminance, type Oklch } from './contrast';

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
  { name: '--background', utility: 'background', role: 'Фон застосунку (D-2 C: #000)' },
  { name: '--stage', utility: 'stage', role: 'Простір порожнього Stage навколо розлому (D-2 C: #000)' },
  { name: '--surface-1', utility: 'surface-1', role: 'Віджети Dock, картки' },
  { name: '--surface-2', utility: 'surface-2', role: 'Вкладені блоки, поля, оверлеї' },
  { name: '--surface-3', utility: 'surface-3', role: 'Hover / активні рядки' },
  { name: '--border', utility: 'border', role: 'Межі віджетів' },
  { name: '--border-strong', utility: 'border-strong', role: 'Межі полів (≥ 3:1, WCAG 1.4.11)' },
  { name: '--foreground', utility: 'foreground', role: 'Основний текст' },
  { name: '--muted-foreground', utility: 'muted-foreground', role: 'Вторинний текст' },
  { name: '--primary', utility: 'primary', role: 'Основна дія — світла заливка (D-13 B)' },
  { name: '--primary-foreground', utility: 'primary-foreground', role: 'Текст на primary' },
  { name: '--signal', utility: 'signal', role: 'Cyan Ion: фокус, активні / вибрані стани' },
  { name: '--signal-foreground', utility: 'signal-foreground', role: 'Текст / іконка на signal' },
  { name: '--signal-muted', utility: 'signal-muted', role: 'Лічильники, тихі індикатори' },
  { name: '--signal-muted-foreground', utility: 'signal-muted-foreground', role: 'Текст на signal-muted' },
  { name: '--danger', utility: 'danger', role: 'Помилки (приглушено, не неон)' },
  { name: '--success', utility: 'success', role: 'Успіх' },
  { name: '--warning', utility: 'warning', role: 'Попередження' },
  { name: '--rift-core', utility: 'rift-core', role: 'Ядро розлому (лише Rift / бренд)' },
  { name: '--rift-glow', utility: 'rift-glow', role: 'Світіння розлому' },
  { name: '--rift-bloom', utility: 'rift-bloom', role: 'Розсіювання розлому' },
  { name: '--rift-haze', utility: 'rift-haze', role: 'Атмосферний серпанок глибини розлому (лише Rift)' },
];

/** Foreground / background pairs that must meet WCAG 2.2 AA (mirrors tokens.test.ts). */
export const contrastRequirements: readonly { fg: `--${string}`; bg: `--${string}`; min: 3 | 4.5 }[] = [
  { fg: '--foreground', bg: '--background', min: 4.5 },
  { fg: '--foreground', bg: '--surface-1', min: 4.5 },
  { fg: '--muted-foreground', bg: '--surface-1', min: 4.5 },
  { fg: '--muted-foreground', bg: '--popover', min: 4.5 },
  { fg: '--primary', bg: '--background', min: 4.5 },
  { fg: '--primary-foreground', bg: '--primary', min: 4.5 },
  { fg: '--signal', bg: '--background', min: 4.5 },
  { fg: '--signal', bg: '--surface-2', min: 3 },
  { fg: '--signal-foreground', bg: '--signal', min: 4.5 },
  { fg: '--signal-muted-foreground', bg: '--signal-muted', min: 4.5 },
  { fg: '--destructive-foreground', bg: '--destructive', min: 4.5 },
  { fg: '--border-strong', bg: '--background', min: 3 },
  { fg: '--border-strong', bg: '--surface-2', min: 3 },
  { fg: '--ring', bg: '--background', min: 3 },
  { fg: '--ring', bg: '--surface-2', min: 3 },
];
