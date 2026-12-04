import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { WorkspaceMock, type ThemeOverrides } from './WorkspaceMock';

/**
 * D-2 — background (DESIGN §9). DECIDED 2026-11-25: C "OLED"; SUPERSEDED 2026-12-02 by D-15
 * (Apple-inspired graphite, background #0B0B0D — the current tokens, story D). A, B and C are kept as a record of
 * the comparison; they override the tokens locally.
 */
const meta = {
  title: 'Prototypes/D-2 Фон',
  component: WorkspaceMock,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof WorkspaceMock>;

export default meta;
type Story = StoryObj<typeof meta>;

const previous: ThemeOverrides = {
  '--background': 'oklch(0.12 0 0)',
  '--stage': 'oklch(0.12 0 0)',
  '--surface-1': 'oklch(0.17 0.005 250)',
  '--surface-2': 'oklch(0.21 0.006 250)',
  '--surface-3': 'oklch(0.25 0.008 250)',
  '--border': 'oklch(0.28 0.01 250)',
};

const proposal: ThemeOverrides = {
  '--background': '#08090B',
  '--stage': '#000000',
  '--surface-1': '#13161A',
  '--surface-2': '#1A1E23',
  '--surface-3': '#22272E',
  '--border': '#262B31',
};

/** A — the tokens before the decision: background oklch(0.12 0 0) ≈ #060606. */
export const A_CurrentTokens: Story = {
  name: 'A · Попередні токени (≈ #060606)',
  args: { theme: previous, caption: 'D-2 · A · фон ≈ #060606 · Stage = фон · поверхні ≈ #0E1012' },
};

/** B — proposal from the Stage 3 brief: app #08090B, empty Stage pure #000, surfaces #13161A. */
export const B_Proposal: Story = {
  name: 'B · Пропозиція (#08090B / #000 / #13161A)',
  args: { theme: proposal, caption: 'D-2 · B · фон #08090B · Stage #000000 · поверхні #13161A' },
  play: async ({ canvasElement }) => {
    // The override reaches the semantic tokens (and therefore every Tailwind utility).
    const root = canvasElement.querySelector<HTMLElement>('.bg-background');
    await expect(getComputedStyle(root as HTMLElement).backgroundColor).toBe('rgb(8, 9, 11)');
  },
};

const oled: ThemeOverrides = {
  '--background': 'oklch(0 0 0)',
  '--stage': 'oklch(0 0 0)',
  '--surface-1': 'oklch(0.172 0.007 258)',
  '--surface-2': 'oklch(0.208 0.009 256)',
  '--surface-3': 'oklch(0.242 0.011 254)',
  '--border': 'oklch(0.254 0.011 254)',
};

/** C — OLED, approved 2026-11-25, superseded by D-15: everything pure black, surfaces slightly lifted. */
export const C_Oled: Story = {
  name: 'C · OLED (усе #000) — замінено D-15',
  args: { theme: oled, caption: 'D-2 · C · фон #000000 · Stage #000000 · поверхні #0E1013 (замінено D-15)' },
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector<HTMLElement>('.bg-background');
    await expect(getComputedStyle(root as HTMLElement).backgroundColor).toBe('oklch(0 0 0)');
  },
};

/** D — D-15 Apple-inspired (2026-12-02): the real tokens, no overrides — #0B0B0D and graphite surfaces. */
export const D_Graphite: Story = {
  name: 'D · Graphite (#0B0B0D) ✓ D-15',
  args: { caption: 'D-15 ✓ · фон #0B0B0D · sidebar #141416 · поверхні #1C1C1E / #242426 / #303033 · межі #343438' },
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector<HTMLElement>('.bg-background');
    await expect(getComputedStyle(root as HTMLElement).backgroundColor).toBe('oklch(0.151 0.004 286)');
  },
};
