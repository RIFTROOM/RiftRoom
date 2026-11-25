import { Field, FieldLabel, Input } from '@riftroom/ui';
import { AuthLink, AuthScreen } from './AuthScreen';

/** Route `/login` — presentation only (Stage 4.6 brings the real flow). */
export function LoginScreen() {
  return (
    <AuthScreen
      title="Вхід"
      description="Увійдіть, щоб повернутися до своїх кімнат і розмов."
      submitLabel="Увійти"
      footer={
        <>
          <span>
            Немає облікового запису? <AuthLink to="/register">Зареєструватися</AuthLink>
          </span>
          <AuthLink to="/">До робочого простору</AuthLink>
        </>
      }
    >
      <Field>
        <FieldLabel htmlFor="login-email">Email</FieldLabel>
        <Input id="login-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="login-password">Пароль</FieldLabel>
        <Input id="login-password" name="password" type="password" autoComplete="current-password" required />
      </Field>
    </AuthScreen>
  );
}
