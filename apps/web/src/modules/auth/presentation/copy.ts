import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
  HANDLE_MAX_LENGTH,
  HANDLE_MIN_LENGTH,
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
  'handle-required': 'Вкажіть ім’я користувача.',
  'handle-invalid': `Від ${HANDLE_MIN_LENGTH} до ${HANDLE_MAX_LENGTH} латинських літер, цифр і «_»; починається з літери. Деякі імена зарезервовані.`,
  'handle-taken': 'Це ім’я користувача вже зайняте. Оберіть інше.',
  'name-invalid': 'Сервер не прийняв це ім’я. Спробуйте інше.',
  'password-too-common': 'Цей пароль надто поширений. Оберіть інший.',
  'password-rejected': 'Сервер не прийняв цей пароль. Оберіть інший.',
};

export const authErrorText: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'Не вдалося увійти з цими даними. Перевірте email і пароль.',
  'email-taken': 'Обліковий запис із цим email уже існує. Увійдіть або відновіть доступ.',
  'invalid-code': 'Код не підходить. Перевірте його й спробуйте ще раз.',
  'code-expired': 'Код більше не дійсний. Почніть спочатку, щоб отримати новий.',
  'no-pending-verification': 'Немає реєстрації, яку потрібно підтвердити.',
  'no-pending-reset': 'Немає запиту на відновлення пароля.',
  'invalid-link': 'Посилання недійсне, уже використане або застаріле. Запросіть новий лист.',
  'rate-limited': 'Забагато спроб. Зачекайте трохи й спробуйте знову.',
  busy: 'Попередня дія ще виконується. Зачекайте мить.',
  cancelled: 'Дію скасовано.',
  unavailable: 'Не вдалося виконати дію. Спробуйте ще раз.',
};

/** Notices of the demo (its session lives in this tab only). */
export const noticeText: Record<AuthNotice, string> = {
  'session-expired': 'Демосесія завершилася. Увійдіть знову, щоб продовжити.',
  'session-invalid': 'Попередню демосесію не вдалося відновити. Увійдіть знову.',
  'session-ended': 'Демосесія завершилася. Увійдіть знову, щоб продовжити.',
  'signed-out': 'Ви вийшли з демосесії.',
  'password-changed': 'Пароль оновлено. Увійдіть із новим паролем.',
  'email-verified': 'Email підтверджено.',
};

/** Notices of an account (its session is the server's). */
export const accountNoticeText: Record<AuthNotice, string> = {
  'session-expired': 'Сесія завершилася. Увійдіть знову, щоб продовжити.',
  'session-invalid': 'Сесію не вдалося відновити. Увійдіть знову.',
  'session-ended': 'Сесія завершилася: ви вийшли в іншій вкладці, сесію завершено з іншого пристрою або вона застаріла. Увійдіть знову.',
  'signed-out': 'Ви вийшли з облікового запису.',
  'password-changed': 'Пароль оновлено, усі сесії завершено. Увійдіть із новим паролем.',
  'email-verified': 'Email підтверджено.',
};

export const noticeFor = (notice: AuthNotice, mode: 'demo' | 'account') => (mode === 'demo' ? noticeText : accountNoticeText)[notice];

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
  handle: 'Ім’я користувача',
  handleHint: `Публічне, як @anna_k: ${HANDLE_MIN_LENGTH}–${HANDLE_MAX_LENGTH} латинських літер, цифр і «_».`,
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
    // An account: confirmation through the link in the e-mail.
    linkDescription: 'Щоб завершити реєстрацію, відкрийте посилання з листа на цьому пристрої.',
    linkSent: (email: string) => `Якщо адреса ${email} може отримати лист підтвердження, ми його надіслали. Посилання діє 24 години.`,
    unverifiedDescription: 'Ви увійшли, але email ще не підтверджено. Відкрийте посилання з листа або надішліть його ще раз. До підтвердження доступні лише ці дії й вихід.',
    resendTitle: 'Надіслати лист ще раз',
    localMail: 'Локальний режим: листи не виходять в інтернет, навіть на справжню адресу.',
    localMailOpen: 'Відкрити локальну пошту (нова вкладка)',
    resend: 'Надіслати лист',
    resending: 'Надсилаємо…',
    logout: 'Вийти',
    loggingOut: 'Виходимо…',
  },
  verifyEmail: {
    title: 'Підтвердження email',
    description: 'Натисніть «Підтвердити», щоб підтвердити адресу. Відкриття посилання саме нічого не змінює.',
    submit: 'Підтвердити',
    submitting: 'Підтверджуємо…',
    missingTitle: 'Посилання неповне',
    missing: 'У посиланні немає коду підтвердження. Відкрийте посилання з листа повністю або запросіть новий лист.',
    doneTitle: 'Email підтверджено',
    doneSignedIn: 'Адресу підтверджено. Ви вже ввійшли в цьому браузері.',
    doneGuest: 'Адресу підтверджено. Тепер увійдіть.',
    doneUnknown: 'Адресу підтверджено, але стан сесії перевірити не вдалося. Спробуйте ще раз.',
    login: 'Увійти',
    continue: 'До робочого простору',
    requestNew: 'Надіслати новий лист',
  },
  forgot: {
    title: 'Відновлення пароля',
    description: 'Вкажіть email облікового запису — ми підготуємо код для нового пароля.',
    submit: 'Отримати код',
    submitting: 'Готуємо код…',
    remembered: 'Згадали пароль?',
    login: 'Увійти',
    // An account: a link in the e-mail, the same answer whatever the address.
    linkDescription: 'Вкажіть email облікового запису — якщо він існує, ми надішлемо посилання для нового пароля.',
    linkSubmit: 'Надіслати посилання',
    linkSubmitting: 'Надсилаємо…',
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
    // An account: the reset link from the e-mail.
    linkSentTitle: 'Перевірте пошту',
    linkSent: (email: string) => `Якщо обліковий запис ${email} існує, ми надіслали на нього посилання для нового пароля. Посилання діє 30 хвилин.`,
    linkDescription: 'Створіть новий пароль. Після збереження всі сесії облікового запису буде завершено, і потрібно буде ввійти знову.',
    linkMissing: 'У посиланні немає коду відновлення. Відкрийте посилання з листа повністю або запросіть новий лист.',
  },
  unavailable: {
    title: 'Сервер недоступний',
    description: 'Не вдалося перевірити сесію: сервер не відповідає. Це не вихід із облікового запису — спробуйте ще раз за мить.',
    retry: 'Спробувати ще раз',
    retrying: 'Перевіряємо…',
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
    logoutFailed: 'Не вдалося вийти: сервер не відповів. Сесія ще активна — спробуйте ще раз.',
    accountDescription: 'Ваш обліковий запис RIFTROOM.',
    handleLabel: 'Ім’я користувача',
    accountExplanation: 'Сесію зберігає сервер у захищеному cookie (HttpOnly); браузерні сховища її не містять. Чати, музика й стрічка поки що демодані цього пристрою.',
  },
  sessions: {
    title: 'Сесії',
    description: 'Пристрої, де відкрито ваш обліковий запис. Поточну сесію завершує кнопка «Вийти».',
    loading: 'Завантажуємо сесії…',
    failed: 'Не вдалося завантажити сесії. Спробуйте ще раз.',
    retry: 'Оновити',
    current: 'Ця сесія',
    lastSeen: (when: string) => `Остання активність: ${when}`,
    revoke: 'Завершити',
    revoking: 'Завершуємо…',
    revoked: 'Сесію завершено.',
    revokeFailed: 'Не вдалося завершити сесію. Спробуйте ще раз.',
    revokeOthers: 'Завершити всі інші',
    revokingOthers: 'Завершуємо інші…',
    revokedOthers: (count: number) => (count === 0 ? 'Інших сесій не було.' : `Завершено інших сесій: ${count}.`),
    none: 'Інших активних сесій немає.',
    truncated: 'Показано не всі сесії. «Завершити всі інші» завершить і решту.',
    device: (kind: string, os: string, browser: string) => `${deviceKind[kind] ?? 'Пристрій'} · ${osName(os)} · ${browserName(browser)}`,
  },
  signedIn: (name: string) => `Ви увійшли як ${name}. Деморежим.`,
  signedInAccount: (name: string) => `Ви увійшли як ${name}.`,
  restoring: 'Перевіряємо сесію…',
} as const;

const TIME = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' });

/** "18:40" — when the demo session ends (today, in this tab). */
export const sessionEndsLabel = (iso: string) => TIME.format(new Date(iso));

const DATE_TIME = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "6 груд., 18:40" — the last activity of a session. */
export const lastSeenLabel = (iso: string) => DATE_TIME.format(new Date(iso));

const deviceKind: Record<string, string> = { desktop: 'Комп’ютер', mobile: 'Телефон', tablet: 'Планшет', unknown: 'Пристрій' };
const osName = (os: string) => (os === 'other' ? 'інша ОС' : os === 'unknown' ? 'невідома ОС' : os);
const browserName = (browser: string) => (browser === 'other' ? 'інший браузер' : browser === 'unknown' ? 'невідомий браузер' : browser);
