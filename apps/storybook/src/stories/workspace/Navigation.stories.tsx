import type { Meta, StoryObj } from '@storybook/react-vite';
import { NavigationSidebar } from '@riftroom/ui';
import { expect, fn, userEvent, within } from 'storybook/test';
import { BrandMark, navItems, notificationsItem, profile, settingsItem } from '../../mocks/workspace';

const meta = {
  title: 'Workspace/Navigation',
  component: NavigationSidebar,
  parameters: { layout: 'centered' },
  args: {
    label: 'Основна навігація',
    items: navItems,
    footerItems: [settingsItem],
    activeId: 'home',
    onNavigate: fn(),
    brand: <BrandMark />,
    profile,
  },
  decorators: [
    (Story) => (
      <div className="h-[640px]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NavigationSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SidebarDefault: Story = { name: 'Sidebar · Default' };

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
