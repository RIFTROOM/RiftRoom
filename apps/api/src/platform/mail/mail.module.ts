import { Module } from '@nestjs/common';
import { loadMailConfig, type MailConfig } from '../config/mail-config.js';
import { MAIL_CONFIG, MAIL_ENV, MailTransport, type MailEnv } from './mail-transport.js';

/**
 * Explicit activation of outgoing mail, like DatabaseModule and RedisModule: only platform/mail itself and a module's
 * infrastructure import it (B8), and AppModule does not — the API start-up, /api/health and the demo need no mail
 * settings. Activation validates RIFTROOM_SMTP_URL, RIFTROOM_MAIL_FROM and RIFTROOM_PUBLIC_WEB_ORIGIN and fails with
 * ApiConfigError (keys only, no values) when one is missing or invalid. No connection is opened until a mail is sent.
 */
@Module({
  providers: [
    { provide: MAIL_ENV, useValue: process.env },
    { provide: MAIL_CONFIG, inject: [MAIL_ENV], useFactory: (env: MailEnv): MailConfig => loadMailConfig(env) },
    MailTransport,
  ],
  exports: [MailTransport, MAIL_CONFIG],
})
export class MailModule {}
