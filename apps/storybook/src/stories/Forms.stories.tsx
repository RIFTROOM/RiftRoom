import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Button,
  Checkbox,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
  Label,
  Slider,
  Switch,
  Textarea,
} from '@riftroom/ui';
import { expect, userEvent } from 'storybook/test';

const meta = {
  title: 'Components/Forms',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Visible labels, descriptions, error state wired through aria-describedby (DESIGN §4). */
export const Fields: Story = {
  render: () => (
    <form className="w-full max-w-sm" onSubmit={(event) => event.preventDefault()}>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="f-name">Ім'я в профілі</FieldLabel>
          <Input id="f-name" autoComplete="nickname" defaultValue="Тарас" />
          <FieldDescription>Його бачать друзі в кімнатах.</FieldDescription>
        </Field>
        <Field data-invalid="true">
          <FieldLabel htmlFor="f-email">Email</FieldLabel>
          <Input id="f-email" type="email" autoComplete="email" defaultValue="taras@" aria-invalid="true" aria-describedby="f-email-error" />
          <FieldError id="f-email-error">Вкажіть повну адресу, наприклад taras@riftroom.app</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="f-about">Про себе</FieldLabel>
          <Textarea id="f-about" placeholder="Що ви слухаєте останнім часом?" />
        </Field>
        <Field>
          <FieldLabel htmlFor="f-disabled">Логін</FieldLabel>
          <Input id="f-disabled" defaultValue="taras.k" disabled />
          <FieldDescription>Логін змінити не можна.</FieldDescription>
        </Field>
        <Button type="submit">Зберегти</Button>
      </FieldGroup>
    </form>
  ),
  play: async ({ canvas }) => {
    const email = canvas.getByRole('textbox', { name: 'Email' });
    await expect(email).toHaveAccessibleDescription('Вкажіть повну адресу, наприклад taras@riftroom.app');
    await expect(canvas.getByRole('textbox', { name: 'Логін' })).toBeDisabled();

    await userEvent.type(canvas.getByRole('textbox', { name: 'Про себе' }), 'Ґрунтовний ембієнт і їжачки');
    await expect(canvas.getByRole('textbox', { name: 'Про себе' })).toHaveValue('Ґрунтовний ембієнт і їжачки');
  },
};

/** Checkbox, Switch and Slider: keyboard operable, disabled states visible. */
export const Controls: Story = {
  render: () => (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div className="flex items-center gap-3">
        <Checkbox id="c-remember" defaultChecked />
        <Label htmlFor="c-remember">Запам'ятати мене</Label>
      </div>
      <div className="flex items-center gap-3">
        <Checkbox id="c-disabled" disabled />
        <Label htmlFor="c-disabled">Недоступна опція</Label>
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="s-autoplay">Автовідтворення</Label>
        <Switch id="s-autoplay" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="s-sync">Синхронізація з кімнатою</Label>
        <Switch id="s-sync" defaultChecked disabled />
      </div>
      <div className="flex flex-col gap-3">
        <Label id="volume-label">Гучність</Label>
        <Slider aria-labelledby="volume-label" defaultValue={[60]} max={100} step={5} />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    const autoplay = canvas.getByRole('switch', { name: 'Автовідтворення' });
    await userEvent.click(autoplay);
    await expect(autoplay).toBeChecked();

    const remember = canvas.getByRole('checkbox', { name: "Запам'ятати мене" });
    remember.focus();
    await userEvent.keyboard(' ');
    await expect(remember).not.toBeChecked();

    const volume = canvas.getByRole('slider');
    volume.focus();
    await userEvent.keyboard('{ArrowRight}');
    await expect(volume).toHaveAttribute('aria-valuenow', '65');
  },
};
