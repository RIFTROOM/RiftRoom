import { RESET_PASSWORD_PAGE, RESET_PASSWORD_TOKEN_PARAMETER } from '@riftroom/contracts';
import type { OutgoingMail } from '../../../../platform/mail/mail-transport.js';

/**
 * The reset link: `<public web origin>/reset-password#token=<token>`. As the verification link: the origin only from
 * trusted configuration (RIFTROOM_PUBLIC_WEB_ORIGIN), the token in the fragment (no server log, no Referer), and
 * opening it changes nothing — the page posts the token with the new password to POST /api/auth/password/reset.
 */
export function passwordResetLink(publicWebOrigin: string, token: string): string {
  const url = new URL(RESET_PASSWORD_PAGE, publicWebOrigin);
  url.hash = `${RESET_PASSWORD_TOKEN_PARAMETER}=${token}`;
  return url.href;
}

/** The plain-text reset mail. Holds the link and nothing of the account. */
export function passwordResetMessage(to: string, link: string): OutgoingMail {
  return {
    to,
    subject: 'RiftRoom: відновлення пароля',
    text: [
      'Хтось (можливо, ви) попросив відновити пароль до RiftRoom для цієї адреси.',
      '',
      'Щоб задати новий пароль, відкрийте посилання. Воно діє 30 хвилин і спрацьовує один раз:',
      link,
      '',
      'Після зміни пароля всі сеанси буде завершено — увійдіть знову з новим паролем.',
      'Якщо ви не просили відновлення, нічого не робіть: пароль залишиться тим самим.',
      '',
    ].join('\n'),
  };
}

/** The notice after a reset (SECURITY §2). No link, no token: it only tells the owner what happened. */
export function passwordChangedMessage(to: string): OutgoingMail {
  return {
    to,
    subject: 'RiftRoom: пароль змінено',
    text: [
      'Пароль до вашого облікового запису RiftRoom щойно змінено через відновлення пароля.',
      'Усі сеанси завершено; щоб продовжити, увійдіть з новим паролем.',
      '',
      'Якщо це були не ви, негайно відновіть пароль ще раз через «Забули пароль?» і перевірте свою пошту.',
      '',
    ].join('\n'),
  };
}
