// VIOLATION api-mail-module-only-from-mail-or-infrastructure (B8): inbound code does not reach the mail server.
import { MailModule } from '../../../platform/mail/mail.module.js';
export const controller = { MailModule };
