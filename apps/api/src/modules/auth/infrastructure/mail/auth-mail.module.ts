import { Module } from '@nestjs/common';
import { MailModule } from '../../../../platform/mail/mail.module.js';
import { PASSWORD_RESET_MAILER, type PasswordResetMailer } from '../../application/ports/password-reset-mailer.port.js';
import { VERIFICATION_MAILER, type VerificationMailer } from '../../application/ports/verification-mailer.port.js';
import { DEFAULT_AUTH_MAIL_POLICY, AUTH_MAIL_POLICY, AuthMailOutbox } from './auth-mail-outbox.js';

/**
 * Explicit activation of outgoing mail for `auth` (B8: platform/mail only from a module's infrastructure) and the
 * binding of the VerificationMailer and PasswordResetMailer ports to one outbox. Needs EVENT_LOG (EventLogModule, registered by AppModule.forRoot).
 */
@Module({
  imports: [MailModule],
  providers: [
    { provide: AUTH_MAIL_POLICY, useValue: DEFAULT_AUTH_MAIL_POLICY },
    AuthMailOutbox,
    { provide: VERIFICATION_MAILER, inject: [AuthMailOutbox], useFactory: (a: AuthMailOutbox): VerificationMailer => a },
    { provide: PASSWORD_RESET_MAILER, inject: [AuthMailOutbox], useFactory: (a: AuthMailOutbox): PasswordResetMailer => a },
  ],
  exports: [VERIFICATION_MAILER, PASSWORD_RESET_MAILER],
})
export class AuthMailModule {}
