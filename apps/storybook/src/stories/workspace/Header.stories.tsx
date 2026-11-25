import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { WorkspaceDemo } from '../../mocks/workspace';

/**
 * DESIGN D-7 — where the system controls live. NOT decided: two compositions of the same components.
 * A: thin full-width transparent bar (brand · search · notifications · profile).
 * B: no top bar; mark at the top of the rail, notifications + profile at its bottom, search in the Chat widget.
 */
const meta = {
  title: 'Workspace/Header (D-7)',
  component: WorkspaceDemo,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof WorkspaceDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const HeaderA: Story = {
  name: 'A · Global header',
  args: { surface: 'empty', header: 'A' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('banner')).toBeInTheDocument();
  },
};

export const HeaderB: Story = {
  name: 'B · Integrated',
  args: { surface: 'empty', header: 'B' },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('banner')).toBeNull();
  },
};
