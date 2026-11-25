import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { WorkspaceMock, type ThemeOverrides } from './WorkspaceMock';

/**
 * D-2 — background (DESIGN §9). NOT approved: three options on the reference composition.
 * Only colours differ; layout, type and the (placeholder) Stage light are identical.
 */
const meta = {
  title: 'Prototypes/D-2 Фон',
  component: WorkspaceMock,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof WorkspaceMock>;

export default meta;
type Story = StoryObj<typeof meta>;

const proposal: ThemeOverrides = {
  '--background': '#08090B',
  '--stage': '#000000',
  '--surface-1': '#13161A',
  '--surface-2': '#1A1E23',
  '--surface-3': '#22272E',
  '--border': '#262B31',
};

const oled: ThemeOverrides = {
  '--background': '#000000',
  '--stage': '#000000',
  '--surface-1': '#0E1013',
  '--surface-2': '#15181C',
  '--surface-3': '#1C2025',
  '--border': '#1F2328',
};

/** A — current tokens: background oklch(0.12 0 0) ≈ #060606, surface-1 ≈ #0E1012, Stage = background. */
export const A_CurrentTokens: Story = {
  name: 'A · Поточні токени',
  args: { caption: 'D-2 · A · фон ≈ #060606 · Stage = фон · поверхні ≈ #0E1012' },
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

/** C — OLED: everything pure black, surfaces slightly lifted. */
export const C_Oled: Story = {
  name: 'C · OLED (усе #000)',
  args: { theme: oled, caption: 'D-2 · C · фон #000000 · Stage #000000 · поверхні #0E1013' },
};
