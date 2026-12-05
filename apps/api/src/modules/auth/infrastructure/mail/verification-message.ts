import { VERIFY_EMAIL_PAGE, VERIFY_EMAIL_TOKEN_PARAMETER } from '@riftroom/contracts';
import type { OutgoingMail } from '../../../../platform/mail/mail-transport.js';

/**
 * The verification link: `<public web origin>/verify-email#token=<token>`. The origin comes only from trusted
 * configuration (RIFTROOM_PUBLIC_WEB_ORIGIN), never from a request header. The token is in the fragment, which
 * browsers send to no server — it stays out of access logs and Referer headers — and opening the link changes
 * nothing: the page posts the token to POST /api/auth/email/verify.
 */
export function verificationLink(publicWebOrigin: string, token: string): string {
  const url = new URL(VERIFY_EMAIL_PAGE, publicWebOrigin);
  url.hash = `${VERIFY_EMAIL_TOKEN_PARAMETER}=${token}`;
  return url.href;
}

/** The plain-text verification mail (Ukrainian, like the product). Holds the link and nothing of the account. */
export function verificationMessage(to: string, link: string): OutgoingMail {
  return {
    to,
    subject: 'RiftRoom: підтвердьте адресу електронної пошти',
    text: [
      'Вітаємо в RiftRoom!',
      '',
      'Щоб підтвердити адресу електронної пошти, відкрийте посилання. Воно діє 24 години і спрацьовує один раз:',
      link,
      '',
      'Якщо ви не реєструвалися в RiftRoom, не відкривайте посилання і просто видаліть цей лист.',
      '',
    ].join('\n'),
  };
}
