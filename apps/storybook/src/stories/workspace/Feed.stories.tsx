import type { Decorator, Meta, StoryObj } from '@storybook/react-vite';
import { FriendsActivity } from '@riftroom/ui';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { FeedDemo, friends, friendsLabels } from '../../mocks/workspace';

/**
 * Home — the Social Feed (D-15, part 2/3): composer, post types, the post menu and Friends Activity.
 * Story-local state; in the app the Social module owns it. Unavailable actions are disabled and say
 * "незабаром"; nothing is sent anywhere.
 */
const meta = {
  title: 'Workspace/Feed',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const page: Decorator = (Story) => (
  <div className="flex h-[900px] w-[760px] max-w-full flex-col">
    <Story />
  </div>
);

/** Text, track, image, recommendation and listening-room posts. */
export const Home: Story = {
  decorators: [page],
  render: () => <FeedDemo withFriendsStrip={false} />,
  play: async ({ canvas }) => {
    const feed = canvas.getByRole('feed', { name: 'Стрічка' });
    await expect(within(feed).getAllByRole('article')).toHaveLength(5);
    const room = within(feed).getByText('Нічна кімната').closest('article') as HTMLElement;
    await expect(within(room).getByRole('button', { name: /Переглянути кімнату/ })).toBeDisabled();
    await expect(within(room).queryByRole('button', { name: /Приєднатися/ })).toBeNull();
  },
};

/** Composer: the empty-post error, publishing on this device, focus staying in the field. */
export const Composer: Story = {
  decorators: [page],
  render: () => <FeedDemo withFriendsStrip={false} />,
  play: async ({ canvas }) => {
    const field = canvas.getByRole('textbox', { name: 'Що у вас нового?' });
    await userEvent.click(canvas.getByRole('button', { name: 'Опублікувати' }));
    await expect(canvas.getByRole('alert')).toHaveTextContent('Напишіть щось або додайте вкладення.');
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(field).toHaveFocus();
    await userEvent.type(field, 'Нічний плейлист готовий');
    await userEvent.click(canvas.getByRole('button', { name: 'Додати поточний трек' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Опублікувати' }));
    const first = within(canvas.getByRole('feed')).getAllByRole('article')[0] as HTMLElement;
    await expect(within(first).getByText('Нічний плейлист готовий')).toBeInTheDocument();
    await expect(within(first).getByText(/лише на цьому пристрої/)).toBeInTheDocument();
    await expect(field).toHaveValue('');
    await expect(field).toHaveFocus();
  },
};

/** Post menu from the keyboard: hide → "undo" focused; undo → back on the menu button. */
export const PostMenu: Story = {
  decorators: [page],
  render: () => <FeedDemo withFriendsStrip={false} />,
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole('button', { name: 'Дії з постом: Марія Шевчук' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await within(canvasElement.ownerDocument.body).findByRole('menu');
    await expect(within(menu).getByRole('menuitem', { name: 'Поскаржитися незабаром' })).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Сховати пост' }));
    const undo = await canvas.findByRole('button', { name: 'Повернути' });
    await waitFor(() => expect(undo).toHaveFocus());
    await userEvent.click(undo);
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Дії з постом: Марія Шевчук' })).toHaveFocus());
  },
};

/** Friends Activity as in the context panel (≥ 64rem). */
export const FriendsPanel: Story = {
  decorators: [
    (Story) => (
      <div className="w-[340px]">
        <Story />
      </div>
    ),
  ],
  render: () => <FriendsActivity labels={friendsLabels} friends={friends} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeInTheDocument();
    await expect(canvas.getByText('Демо-статуси, не в реальному часі')).toBeInTheDocument();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4);
    await expect(canvas.queryAllByRole('button')).toHaveLength(0);
  },
};

/** Friends Activity as a strip above the feed (tablet, phone — no context panel). */
export const FriendsStrip: Story = {
  decorators: [
    (Story) => (
      <div className="w-[360px]">
        <Story />
      </div>
    ),
  ],
  render: () => <FriendsActivity labels={friendsLabels} friends={friends} variant="strip" headingLevel={3} />,
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector('ul') as HTMLElement;
    // Scrolls sideways inside itself; the page does not.
    await expect(list.scrollWidth).toBeGreaterThan(list.clientWidth);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
