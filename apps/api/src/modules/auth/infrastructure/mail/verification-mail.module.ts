import { Module } from '@nestjs/common';
import { MailModule } from '../../../../platform/mail/mail.module.js';
import { VERIFICATION_MAILER, type VerificationMailer } from '../../application/ports/verification-mailer.port.js';
import { DEFAULT_VERIFICATION_MAIL_POLICY, VERIFICATION_MAIL_POLICY, VerificationMailOutbox } from './verification-mail-outbox.js';

/**
 * Explicit activation of outgoing mail for `auth` (B8: platform/mail only from a module's infrastructure) and the
 * binding of the VerificationMailer port. Needs EVENT_LOG (EventLogModule, registered by AppModule.forRoot).
 */
@Module({
  imports: [MailModule],
  providers: [
    { provide: VERIFICATION_MAIL_POLICY, useValue: DEFAULT_VERIFICATION_MAIL_POLICY },
    VerificationMailOutbox,
    { provide: VERIFICATION_MAILER, inject: [VerificationMailOutbox], useFactory: (a: VerificationMailOutbox): VerificationMailer => a },
  ],
  exports: [VERIFICATION_MAILER],
})
export class VerificationMailModule {}
