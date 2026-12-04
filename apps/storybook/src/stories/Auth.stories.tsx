import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type FormEvent } from 'react';
import { AuthLayout, AuthMessages, Badge, Button, DemoCode, Field, FieldDescription, FieldLabel, Input, LoaderCircle, PasswordInput, Separator } from '@riftroom/ui';
import { expect, userEvent } from 'storybook/test';

/*
 * The Auth screens of Stage 4.6 (DESIGN §4, D-15 Apple-inspired Dark Minimalism) built from the
 * @riftroom/ui pieces the app uses: AuthLayout, PasswordInput, AuthMessages, DemoCode. The app's
 * forms (modules/auth/presentation) add behaviour; here — every visual state, with axe on each story.
 */

const meta = {
  title: 'Screens/Auth',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const passwordLabels = { toggle: 'Показати пароль', capsLock: 'Увімкнено Caps Lock.' };
const brand = (
  <a href="#home" aria-label="RIFTROOM — на головну" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
    RIFTROOM
  </a>
);
const badge = (
  <Badge variant="outline" className="border-border text-muted-foreground">
    Деморежим
  </Badge>
);
const inputClass = 'h-11 text-base md:text-base';
const link = 'text-foreground underline decoration-border-strong underline-offset-4';

function LoginForm({ busy = false, error, emailError }: { busy?: boolean; error?: string; emailError?: string }) {
  return (
    <AuthLayout
      brand={brand}
      badge={badge}
      title="Вхід"
      description="Увійдіть, щоб продовжити у RIFTROOM."
      footer={
        <span>
          Немає облікового запису?{' '}
          <a href="#register" className={link}>
            Створити обліковий запис
          </a>
        </span>
      }
    >
      <form noValidate aria-busy={busy || undefined} className="flex flex-col gap-5" onSubmit={(event: FormEvent) => event.preventDefault()}>
        <Field data-invalid={emailError ? true : undefined}>
          <FieldLabel htmlFor="s-email">Email</FieldLabel>
          <Input
            id="s-email"
            name="email"
            type="email"
            autoComplete="username"
            readOnly={busy}
            defaultValue={emailError ? 'olena@' : ''}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 's-email-error' : undefined}
            className={inputClass}
          />
          {emailError && (
            <p id="s-email-error" className="text-caption text-destructive">
              {emailError}
            </p>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="s-password">Пароль</FieldLabel>
          <PasswordInput id="s-password" name="password" autoComplete="current-password" readOnly={busy} labels={passwordLabels} className={inputClass} />
        </Field>
        <p className="text-caption text-muted-foreground">Деморежим: пароль ніде не зберігається й не перевіряється.</p>
        <AuthMessages error={error} status={busy ? 'Входимо…' : undefined} />
        <Button type="submit" size="lg" aria-disabled={busy || undefined} className="h-11 w-full text-base aria-disabled:opacity-70">
          {busy && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
          {busy ? 'Входимо…' : 'Увійти'}
        </Button>
      </form>
      <div className="flex items-center gap-3 text-caption text-muted-foreground" aria-hidden="true">
        <Separator className="flex-1" />
        або
        <Separator className="flex-1" />
      </div>
      <Button type="button" variant="outline" size="lg" className="h-11 w-full text-base">
        Увійти в деморежим
      </Button>
    </AuthLayout>
  );
}

/** Login: email, password with show / hide, the demo session. */
export const Login: Story = {
  render: () => <LoginForm />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { level: 1, name: 'Вхід' })).toBeVisible();
    const password = canvas.getByLabelText('Пароль');
    await expect(password).toHaveAttribute('type', 'password');
    await expect(password).toHaveAttribute('autocomplete', 'current-password');
    const toggle = canvas.getByRole('button', { name: 'Показати пароль' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await userEvent.type(password, 'Пароль із пробілами');
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(password).toHaveAttribute('type', 'text');
    await expect(password).toHaveValue('Пароль із пробілами');
  },
};

/** Errors: under the field (aria-describedby) and the form's alert; nothing says which part was wrong. */
export const LoginErrors: Story = {
  render: () => <LoginForm emailError="Вкажіть повну адресу, наприклад name@example.com." error="Не вдалося увійти з цими даними. Перевірте email і пароль." />,
  play: async ({ canvas }) => {
    const email = canvas.getByLabelText('Email');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await expect(email).toHaveAccessibleDescription('Вкажіть повну адресу, наприклад name@example.com.');
    await expect(canvas.getByRole('alert')).toHaveTextContent('Не вдалося увійти з цими даними');
  },
};

/** Busy: the action stays focusable (aria-disabled), the fields read-only, progress in a live region. */
export const LoginBusy: Story = {
  render: () => <LoginForm busy />,
  play: async ({ canvas }) => {
    const submit = canvas.getByRole('button', { name: 'Входимо…' });
    await expect(submit).toHaveAttribute('aria-disabled', 'true');
    await expect(canvas.getByRole('status')).toHaveTextContent('Входимо…');
    await expect(canvas.getByLabelText('Email')).toHaveAttribute('readonly');
  },
};

/** Register: name, email, a new password twice (password-manager friendly). */
export const Register: Story = {
  render: () => (
    <AuthLayout brand={brand} badge={badge} title="Створення облікового запису" description="Створіть обліковий запис RIFTROOM.">
      <form noValidate className="flex flex-col gap-5" onSubmit={(event) => event.preventDefault()}>
        <Field>
          <FieldLabel htmlFor="r-name">Ім’я</FieldLabel>
          <Input id="r-name" name="displayName" autoComplete="name" className={inputClass} />
        </Field>
        <Field>
          <FieldLabel htmlFor="r-email">Email</FieldLabel>
          <Input id="r-email" name="email" type="email" autoComplete="username" className={inputClass} />
        </Field>
        <Field>
          <FieldLabel htmlFor="r-password">Пароль</FieldLabel>
          <PasswordInput id="r-password" name="password" autoComplete="new-password" aria-describedby="r-password-hint" labels={passwordLabels} className={inputClass} />
          <FieldDescription id="r-password-hint" className="text-caption">
            Щонайменше 8 символів. Можна використовувати пробіли.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="r-confirm">Повторіть пароль</FieldLabel>
          <PasswordInput id="r-confirm" name="confirmPassword" autoComplete="new-password" labels={passwordLabels} className={inputClass} />
        </Field>
        <Button type="submit" size="lg" className="h-11 w-full text-base">
          Створити обліковий запис
        </Button>
      </form>
    </AuthLayout>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Пароль')).toHaveAccessibleDescription('Щонайменше 8 символів. Можна використовувати пробіли.');
    for (const field of [canvas.getByLabelText('Пароль'), canvas.getByLabelText('Повторіть пароль')]) await expect(field).toHaveAttribute('autocomplete', 'new-password');
    await expect(canvas.getAllByRole('button', { name: 'Показати пароль' })).toHaveLength(2);
  },
};

/** Verify (demo): the code is shown here — the demo sends no email, and says so. */
export const VerifyDemo: Story = {
  render: function Render() {
    const [status, setStatus] = useState<string>();
    return (
      <AuthLayout brand={brand} badge={badge} title="Підтвердження email" description="Підтвердіть адресу olena@example.com, щоб завершити реєстрацію.">
        <DemoCode label="Демокод підтвердження" code="424242" description="Деморежим: лист не надсилається. Код діє лише в цій вкладці 15 хвилин." />
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            setStatus('Перевіряємо…');
          }}
        >
          <Field>
            <FieldLabel htmlFor="v-code">Код підтвердження</FieldLabel>
            <Input id="v-code" name="code" inputMode="numeric" autoComplete="one-time-code" className={inputClass} />
          </Field>
          <AuthMessages status={status} />
          <Button type="submit" size="lg" className="h-11 w-full text-base">
            Підтвердити
          </Button>
        </form>
      </AuthLayout>
    );
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('424242')).toBeVisible();
    await expect(canvas.getByText(/лист не надсилається/)).toBeVisible();
    await expect(canvas.queryByText(/надіслали/)).toBeNull();
    await userEvent.type(canvas.getByLabelText('Код підтвердження'), '424242');
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByRole('status')).toHaveTextContent('Перевіряємо…');
  },
};

/** Account: the demo profile and "Вийти". */
export const Account: Story = {
  render: () => (
    <AuthLayout brand={brand} title="Профіль" description="Ваш демопрофіль у цій вкладці браузера.">
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-surface-2 text-lead">
          ДК
        </span>
        <div className="flex flex-col gap-1">
          <p className="text-title font-semibold">Демо-користувач</p>
          {badge}
        </div>
      </div>
      <p className="text-caption text-muted-foreground">Демосесія зберігається лише в цій вкладці до її закриття або виходу. Пароль ніде не зберігається.</p>
      <Button type="button" variant="outline" size="lg" className="h-11 w-full text-base">
        Вийти
      </Button>
    </AuthLayout>
  ),
};
