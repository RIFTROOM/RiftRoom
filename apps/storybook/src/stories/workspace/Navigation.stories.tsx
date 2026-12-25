import type { Meta, StoryObj } from '@storybook/react-vite';
import { NavigationSidebar, WorkspaceFrame } from '@riftroom/ui';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Brand, navItems, notificationsItem, profile, settingsItem } from '../../mocks/workspace';

const meta = {
  title: 'Workspace/Navigation',
  component: NavigationSidebar,
  parameters: { layout: 'fullscreen' },
  args: {
    label: 'Основна навігація',
    items: navItems,
    footerItems: [settingsItem],
    activeId: 'home',
    onNavigate: fn(),
    brand: <Brand rail />,
    profile,
  },
  // It floats where the geometry of the frame puts it: 800 px of width give the icon rail.
  decorators: [
    (Story, { parameters }) => (
      <div style={{ width: (parameters['frameWidth'] as number | undefined) ?? 800, height: 640 }}>
        <WorkspaceFrame className="h-full" navigation={<Story />} stage={null} />
      </div>
    ),
  ],
} satisfies Meta<typeof NavigationSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SidebarDefault: Story = { name: 'Sidebar · Default' };

/** 1200 px: labels, and what is not there yet says so. */
export const SidebarLabels: Story = {
  name: 'Sidebar · Labels',
  parameters: { frameWidth: 1200 },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('navigation').getBoundingClientRect().width).toBe(222);
    await expect(canvas.getByText('Збережене')).toBeVisible();
  },
};

export const SidebarActive: Story = {
  name: 'Sidebar · Active',
  args: { activeId: 'music', footerItems: [notificationsItem, settingsItem] },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole('button', { name: 'Музика' })).toHaveAttribute('aria-current', 'page');
    // Neutral active plate, not a cyan fill (D-13).
    const active = getComputedStyle(canvas.getByRole('button', { name: 'Музика' }));
    await expect(active.backgroundColor).not.toMatch(/oklch\(0\.85 0\.14 200/);
    await userEvent.click(canvas.getByRole('button', { name: 'Чат' }));
    await expect(args.onNavigate).toHaveBeenCalledWith('chat');
  },
};

export const SidebarKeyboard: Story = {
  name: 'Sidebar · Keyboard navigation',
  play: async ({ canvas, canvasElement }) => {
    const home = canvas.getByRole('button', { name: 'Головна' });
    home.focus();
    // The disabled "soon" items are skipped: Головна → Музика → Чат → Налаштування.
    await userEvent.keyboard('{ArrowDown}');
    await expect(canvas.getByRole('button', { name: 'Музика' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await expect(canvas.getByRole('button', { name: 'Налаштування' })).toHaveFocus();
    await userEvent.keyboard('{End}');
    await expect(canvas.getByRole('button', { name: profile.label })).toHaveFocus();
    // Tooltip names the icon-only control on focus / hover.
    await userEvent.hover(home);
    await expect(await within(canvasElement.ownerDocument.body).findByRole('tooltip')).toHaveTextContent('Головна');
  },
};
