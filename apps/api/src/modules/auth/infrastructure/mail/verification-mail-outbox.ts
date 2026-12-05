import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { MailConfig } from '../../../../platform/config/mail-config.js';
import { MAIL_CONFIG, MailTransport } from '../../../../platform/mail/mail-transport.js';
import { EVENT_LOG, type EventLog } from '../../../../shared/event-log.js';
import type { VerificationMail, VerificationMailer } from '../../application/ports/verification-mailer.port.js';
import { verificationLink, verificationMessage } from './verification-message.js';

/** Nest token of the delivery policy (replaced in tests). */
export const VERIFICATION_MAIL_POLICY = Symbol('VERIFICATION_MAIL_POLICY');

export interface VerificationMailPolicy {
  /** Waits before the 2nd, 3rd… attempt; their count + 1 is the number of attempts. */
  readonly retryDelaysMs: readonly number[];
  /** Deliveries in progress (including those waiting to retry); one more is dropped. */
  readonly maxPending: number;
  /** How long shutdown waits for deliveries in progress. */
  readonly drainTimeoutMs: number;
}

export const DEFAULT_VERIFICATION_MAIL_POLICY: VerificationMailPolicy = {
  retryDelaysMs: [2_000, 10_000],
  maxPending: 500,
  drainTimeoutMs: 5_000,
};

/** Operational events (EventLog). Fields: attempt numbers only — never the address, link or token. */
export const MAIL_EVENTS = Object.freeze({
  sent: 'auth.verification_mail.sent',
  failed: 'auth.verification_mail.failed',
  dropped: 'auth.verification_mail.dropped',
});

/**
 * VerificationMailer that delivers in the background, after the request (and its transaction) has ended: `send`
 * returns at once, the SMTP exchange runs on its own with a few bounded retries. A mail that still fails is logged
 * as a fixed event and given up — the account stays unverified and the user asks for a new link (resend, AUTH-2),
 * which is the recovery path. Nothing about a delivery ever reaches the HTTP answer.
 *
 * Deliberately not a durable queue (ARCHITECTURE §5.3 plans BullMQ for auth mail): a queued job would have to keep
 * the plaintext token in Redis, while the database keeps only its hash. A restart loses at most the mails in flight;
 * resending covers them as well.
 */
@Injectable()
export class VerificationMailOutbox implements VerificationMailer, OnApplicationShutdown {
  private readonly pending = new Set<Promise<void>>();
  private readonly waits = new Set<() => void>();
  private closing = false;

  constructor(
    @Inject(MailTransport) private readonly transport: MailTransport,
    @Inject(MAIL_CONFIG) private readonly config: MailConfig,
    @Inject(EVENT_LOG) private readonly events: EventLog,
    @Inject(VERIFICATION_MAIL_POLICY) private readonly policy: VerificationMailPolicy,
  ) {}

  send({ to, token }: VerificationMail): void {
    if (this.closing || this.pending.size >= this.policy.maxPending) {
      this.events.warn(MAIL_EVENTS.dropped);
      return;
    }
    const message = verificationMessage(to, verificationLink(this.config.publicWebOrigin, token));
    const delivery = this.deliver(message).finally(() => this.pending.delete(delivery));
    this.pending.add(delivery);
  }

  /** Resolves when every delivery handed over so far has finished — test support and shutdown. */
  async settled(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled(this.pending);
  }

  async onApplicationShutdown(): Promise<void> {
    this.closing = true;
    // No more retries: pending waits end now, an attempt in progress gets the drain timeout to finish.
    for (const wake of this.waits) wake();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([this.settled(), new Promise<void>((resolve) => (timer = setTimeout(resolve, this.policy.drainTimeoutMs)))]);
    clearTimeout(timer);
  }

  private async deliver(message: ReturnType<typeof verificationMessage>): Promise<void> {
    const attempts = this.policy.retryDelaysMs.length + 1;
    for (let attempt = 1; ; attempt += 1) {
      try {
        await this.transport.send(message);
        this.events.info(MAIL_EVENTS.sent, { attempt });
        return;
      } catch {
        // MailDeliveryError carries nothing; the cause is not read (it may hold the address or server replies).
        if (attempt >= attempts || this.closing) {
          this.events.warn(MAIL_EVENTS.failed, { attempts: attempt });
          return;
        }
      }
      await this.wait(this.policy.retryDelaysMs[attempt - 1] ?? 0);
      // Shutdown ended the wait: no further attempt.
      if (this.closing) {
        this.events.warn(MAIL_EVENTS.failed, { attempts: attempt });
        return;
      }
    }
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const wake = (): void => {
        clearTimeout(timer);
        this.waits.delete(wake);
        resolve();
      };
      const timer = setTimeout(wake, ms);
      // A retry waiting must not keep the process alive on its own.
      timer.unref();
      this.waits.add(wake);
    });
  }
}
