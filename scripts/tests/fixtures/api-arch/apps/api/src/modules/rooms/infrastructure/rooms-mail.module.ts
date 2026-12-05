// ALLOWED (B8): a module's infrastructure activates outgoing mail by importing MailModule.
import { MailModule } from '../../../platform/mail/mail.module.js';
export const RoomsMailModule = { imports: [MailModule] };
