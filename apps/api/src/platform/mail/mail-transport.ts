import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { MailConfig } from '../config/mail-config.js';

/** The environment MailModule reads its settings from (`process.env`; replaced in tests). */
export const MAIL_ENV = Symbol('MAIL_ENV');
export type MailEnv = Readonly<Record<string, string | undefined>>;

/** The validated MailConfig (loadMailConfig). Holds no secret: credentials are not accepted. */
export const MAIL_CONFIG = Symbol('MAIL_CONFIG');

/** Bounds of one SMTP delivery: a stuck server fails the attempt instead of holding it forever. */
export const SMTP_TIMEOUTS_MS = Object.freeze({ connection: 5_000, greeting: 5_000, socket: 10_000 });

export interface OutgoingMail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/**
 * A delivery failed. Carries nothing of the cause: nodemailer's errors and the server's replies can contain
 * addresses, host names and message content.
 */
export class MailDeliveryError extends Error {
  override readonly name = 'MailDeliveryError';

  constructor() {
    super('The mail could not be delivered to the mail server');
  }
}

/**
 * Plain-text mail over SMTP (nodemailer — B8: only platform/mail uses it). One connection per mail, no pool, bounded
 * by SMTP_TIMEOUTS_MS. TLS is not attempted: the only allowed server is a local one (platform/config/mail-config.ts).
 * No file or URL access for content, no nodemailer logging. The address is passed as a single address object, so it
 * can never be read as a list of recipients.
 */
@Injectable()
export class MailTransport implements OnApplicationShutdown {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(@Inject(MAIL_CONFIG) { smtp, from }: MailConfig) {
    this.from = from;
    this.transporter = createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: false,
      ignoreTLS: true,
      pool: false,
      connectionTimeout: SMTP_TIMEOUTS_MS.connection,
      greetingTimeout: SMTP_TIMEOUTS_MS.greeting,
      socketTimeout: SMTP_TIMEOUTS_MS.socket,
      disableFileAccess: true,
      disableUrlAccess: true,
      logger: false,
      debug: false,
    });
  }

  async send({ to, subject, text }: OutgoingMail): Promise<void> {
    try {
      await this.transporter.sendMail({ from: this.from, to: { name: '', address: to }, subject, text, disableFileAccess: true, disableUrlAccess: true });
    } catch {
      throw new MailDeliveryError();
    }
  }

  onApplicationShutdown(): void {
    this.transporter.close();
  }
}
