import { Field, FieldDescription, FieldLabel, Input } from '@riftroom/ui';
import { AuthLink, AuthScreen } from './AuthScreen';

/** Route `/register` — presentation only (Stage 4.6 brings the real flow). */
export function RegisterScreen() {
  return (
    <AuthScreen
      title="Реєстрація"
      description="Створіть обліковий запис RIFTROOM."
      submitLabel="Створити обліковий запис"
      footer={
        <>
          <span>
            Уже є обліковий запис? <AuthLink to="/login">Увійти</AuthLink>
          </span>
          <AuthLink to="/">До робочого простору</AuthLink>
        </>
      }
    >
      <Field>
        <FieldLabel htmlFor="register-name">Ім’я</FieldLabel>
        <Input id="register-name" name="name" autoComplete="nickname" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="register-email">Email</FieldLabel>
        <Input id="register-email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field>
        <FieldLabel htmlFor="register-password">Пароль</FieldLabel>
        <Input id="register-password" name="password" type="password" autoComplete="new-password" minLength={8} required aria-describedby="register-password-hint" />
        <FieldDescription id="register-password-hint">Щонайменше 8 символів.</FieldDescription>
      </Field>
    </AuthScreen>
  );
}
