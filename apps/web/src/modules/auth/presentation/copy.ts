import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../domain/credentials';
import type { AuthErrorCode, AuthNotice } from '../domain/errors';
import type { FieldError } from '../domain/forms';

/** Ukrainian copy of the Auth screens. Domain and application carry codes only. */

export const fieldErrorText: Record<FieldError, string> = {
  'email-required': 'Вкажіть email.',
  'email-invalid': 'Вкажіть повну адресу, наприклад name@example.com.',
  'password-required': 'Вкажіть пароль.',
  'password-too-short': `Пароль має містити щонайменше ${PASSWORD_MIN_LENGTH} символів.`,
  'password-too-long': `Пароль може містити щонайбільше ${PASSWORD_MAX_LENGTH} символів.`,
  'name-required': 'Вкажіть ім’я.',
  'name-too-short': `Ім’я має містити щонайменше ${DISPLAY_NAME_MIN_LENGTH} символи.`,
  'name-too-long': `Ім’я може містити щонайбільше ${DISPLAY_NAME_MAX_LENGTH} символів.`,
  'confirm-required': 'Повторіть пароль.',
  'password-mismatch': 'Паролі не збігаються.',
  'code-required': 'Вкажіть код.',
  'code-invalid': 'Код складається з 6 цифр.',
};

export const authErrorText: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'Не вдалося увійти з цими даними. Перевірте email і пароль.',
  'email-taken': 'Обліковий запис із цим email уже існує. Увійдіть або відновіть доступ.',
  'invalid-code': 'Код не підходить. Перевірте його й спробуйте ще раз.',
  'code-expired': 'Код більше не дійсний. Почніть спочатку, щоб отримати новий.',
  'no-pending-verification': 'Немає реєстрації, яку потрібно підтвердити.',
  'no-pending-reset': 'Немає запиту на відновлення пароля.',
  busy: 'Попередня дія ще виконується. Зачекайте мить.',
  cancelled: 'Дію скасовано.',
  unavailable: 'Не вдалося виконати дію. Спробуйте ще раз.',
};

export const noticeText: Record<AuthNotice, string> = {
  'session-expired': 'Демосесія завершилася. Увійдіть знову, щоб продовжити.',
  'session-invalid': 'Попередню демосесію не вдалося відновити. Увійдіть знову.',
  'signed-out': 'Ви вийшли з демосесії.',
  'password-changed': 'Пароль оновлено. Увійдіть із новим паролем.',
};

export const passwordLabels = { toggle: 'Показати пароль', capsLock: 'Увімкнено Caps Lock.' };

export const copy = {
  brand: 'RIFTROOM — на головну',
  demoBadge: 'Деморежим',
  demoBadgeTitle: 'Деморежим: обліковий запис і сесія існують лише в цій вкладці браузера; нічого не надсилається на сервер.',
  /** Shown on the forms when the adapter is the demo one (MVP.md: honest about what this is). */
  demoPasswordNote:
    'Деморежим: пароль ніде не зберігається й не перевіряється. Доступні демопрофіль demo@riftroom.example і профілі, створені в цій вкладці.',
  email: 'Email',
  password: 'Пароль',
  newPassword: 'Новий пароль',
  confirmPassword: 'Повторіть пароль',
  displayName: 'Ім’я',
  code: 'Код підтвердження',
  passwordHint: `Щонайменше ${PASSWORD_MIN_LENGTH} символів. Можна використовувати пробіли.`,
  codeHint: '6 цифр.',
  or: 'або',
  backHome: 'До робочого простору',

  login: {
    title: 'Вхід',
    description: 'Увійдіть, щоб продовжити у RIFTROOM.',
    submit: 'Увійти',
    submitting: 'Входимо…',
    demo: 'Увійти в деморежим',
    demoBusy: 'Відкриваємо деморежим…',
    register: 'Створити обліковий запис',
    noAccount: 'Немає облікового запису?',
    forgot: 'Забули пароль?',
  },
  register: {
    title: 'Створення облікового запису',
    description: 'Створіть обліковий запис RIFTROOM.',
    submit: 'Створити обліковий запис',
    submitting: 'Створюємо…',
    haveAccount: 'Уже є обліковий запис?',
    login: 'Увійти',
  },
  verify: {
    title: 'Підтвердження email',
    description: (email: string) => `Підтвердіть адресу ${email}, щоб завершити реєстрацію.`,
    emailSent: (email: string) => `Ми надіслали код на ${email}.`,
    demoCodeLabel: 'Демокод підтвердження',
    demoCodeDescription: 'Деморежим: лист не надсилається. Код діє лише в цій вкладці 15 хвилин.',
    submit: 'Підтвердити',
    submitting: 'Перевіряємо…',
    missingTitle: 'Немає що підтверджувати',
    missing: 'Підтвердження починається з реєстрації. Якщо вкладку перезавантажили, створіть обліковий запис ще раз — демодані не переживають перезавантаження до підтвердження.',
    restart: 'Зареєструватися',
  },
  forgot: {
    title: 'Відновлення пароля',
    description: 'Вкажіть email облікового запису — ми підготуємо код для нового пароля.',
    submit: 'Отримати код',
    submitting: 'Готуємо код…',
    remembered: 'Згадали пароль?',
    login: 'Увійти',
  },
  reset: {
    title: 'Новий пароль',
    description: (email: string) => `Створіть новий пароль для ${email}.`,
    emailSent: (email: string) => `Якщо обліковий запис ${email} існує, ми надіслали на нього код.`,
    demoCodeLabel: 'Демокод відновлення',
    demoCodeDescription: 'Деморежим: лист не надсилається, а новий пароль ніде не зберігається — у деморежимі пароль не перевіряється.',
    submit: 'Зберегти пароль',
    submitting: 'Зберігаємо…',
    missingTitle: 'Немає запиту на відновлення',
    missing: 'Новий пароль задається після запиту коду. Якщо вкладку перезавантажили, почніть спочатку.',
    restart: 'Відновити пароль',
  },
  account: {
    title: 'Профіль',
    description: 'Ваш демопрофіль у цій вкладці браузера.',
    demoStatus: 'Деморежим',
    demoExplanation: 'Демосесія зберігається лише в цій вкладці (sessionStorage) до її закриття або виходу. Пароль ніде не зберігається. Чати, музика й стрічка — демодані цього пристрою: вихід їх не очищає.',
    emailLabel: 'Email',
    sessionLabel: 'Сесія до',
    logout: 'Вийти',
    loggingOut: 'Виходимо…',
  },
  signedIn: (name: string) => `Ви увійшли як ${name}. Деморежим.`,
  restoring: 'Перевіряємо сесію…',
} as const;

const TIME = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' });

/** "18:40" — when the demo session ends (today, in this tab). */
export const sessionEndsLabel = (iso: string) => TIME.format(new Date(iso));
