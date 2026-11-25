import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@riftroom/ui';
import { expect, fn, userEvent } from 'storybook/test';

const meta = {
  title: 'Components/Buttons',
  component: Button,
  args: { children: 'Увійти', onClick: fn() },
  argTypes: {
    variant: { control: 'select', options: ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] },
    size: { control: 'select', options: ['default', 'xs', 'sm', 'lg'] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Proves the full chain: @riftroom/ui source → Tailwind 4 → RIFTROOM tokens → real browser. */
export const Primary: Story = {
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole('button', { name: 'Увійти' });

    // Tailwind generated the class and the token resolved to the neon primary (not transparent).
    const styles = getComputedStyle(button);
    await expect(styles.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    await expect(styles.fontFamily).toContain('Inter Variable');
    await expect(Number.parseFloat(styles.borderTopLeftRadius)).toBe(6);

    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledOnce();

    // Keyboard reachability. The visual focus ring (:focus-visible) depends on whether the host frame
    // has keyboard focus, so it is checked visually in Storybook rather than asserted here.
    button.blur();
    await userEvent.tab();
    await expect(button).toHaveFocus();
  },
};

export const Variants: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-3">
      <Button {...args}>Primary</Button>
      <Button {...args} variant="secondary">
        Secondary
      </Button>
      <Button {...args} variant="outline">
        Outline
      </Button>
      <Button {...args} variant="ghost">
        Ghost
      </Button>
      <Button {...args} variant="destructive">
        Видалити
      </Button>
      <Button {...args} variant="link">
        Посилання
      </Button>
    </div>
  ),
};

export const Disabled: Story = {
  args: { disabled: true, children: 'Входимо…' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Входимо…' })).toBeDisabled();
  },
};
