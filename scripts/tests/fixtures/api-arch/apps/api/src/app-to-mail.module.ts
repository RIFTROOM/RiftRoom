// VIOLATION api-mail-module-only-from-mail-or-infrastructure (B8): the composition root does not activate mail.
import { MailModule } from './platform/mail/mail.module.js';
export const AppModule = { imports: [MailModule] };
