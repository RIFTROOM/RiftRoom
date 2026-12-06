import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MailConfig } from '../../../../platform/config/mail-config.js';
import { MailDeliveryError, type MailTransport, type OutgoingMail } from '../../../../platform/mail/mail-transport.js';
import type { EventFields, EventLog } from '../../../../shared/event-log.js';
import {
  PASSWORD_CHANGED_MAIL_EVENTS,
  PASSWORD_RESET_MAIL_EVENTS,
  VERIFICATION_MAIL_EVENTS,
  AuthMailOutbox,
  type AuthMailPolicy,
} from './auth-mail-outbox.js';
import { passwordResetLink } from './password-reset-message.js';
import { verificationLink } from './verification-message.js';

const TOKEN = 'T'.repeat(43);
const CONFIG: MailConfig = { smtp: { host: '127.0.0.1', port: 1025 }, from: 'RiftRoom <no-reply@riftroom.test>', publicWebOrigin: 'http://localhost:5173' };
const POLICY: AuthMailPolicy = { retryDelaysMs: [10, 20], maxPending: 2, drainTimeoutMs: 200 };

class FakeTransport {
  readonly sent: OutgoingMail[] = [];
  failures = 0;
  hang = false;

  /** Asynchronous like SMTP: the outcome comes after the caller has moved on. */
  async send(mail: OutgoingMail): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
    if (this.hang) return new Promise(() => undefined);
    if (this.failures > 0) {
      this.failures -= 1;
      throw new MailDeliveryError();
    }
    this.sent.push(mail);
  }
}

class RecordingEvents implements EventLog {
  readonly records: { level: string; event: string; fields?: EventFields }[] = [];
  info(event: string, fields?: EventFields): void {
    this.records.push({ level: 'info', event, ...(fields && { fields }) });
  }
  warn(event: string, fields?: EventFields): void {
    this.records.push({ level: 'warn', event, ...(fields && { fields }) });
  }
  error(event: string, fields?: EventFields): void {
    this.records.push({ level: 'error', event, ...(fields && { fields }) });
  }
}

function outbox(policy = POLICY) {
  const transport = new FakeTransport();
  const events = new RecordingEvents();
  return { transport, events, outbox: new AuthMailOutbox(transport as unknown as MailTransport, CONFIG, events, policy) };
}

afterEach(() => vi.useRealTimers());

describe('verification link and message', () => {
  it('the link is the configured origin, the page and the token in the fragment', () => {
    expect(verificationLink('http://localhost:5173', TOKEN)).toBe(`http://localhost:5173/verify-email#token=${TOKEN}`);
    expect(verificationLink('https://riftroom.example', TOKEN)).toBe(`https://riftroom.example/verify-email#token=${TOKEN}`);
  });
});

describe('AuthMailOutbox', () => {
  it('send returns at once; the mail is delivered in the background with the link from configuration', async () => {
    const { transport, events, outbox: box } = outbox();
    box.send({ to: 'anna@example.test', token: TOKEN });
    expect(transport.sent).toHaveLength(0);

    await box.settled();
    expect(transport.sent).toEqual([
      {
        to: 'anna@example.test',
        subject: 'RiftRoom: підтвердьте адресу електронної пошти',
        text: expect.stringContaining(`\nhttp://localhost:5173/verify-email#token=${TOKEN}\n`),
      },
    ]);
    expect(events.records).toEqual([{ level: 'info', event: VERIFICATION_MAIL_EVENTS.sent, fields: { attempt: 1 } }]);
  });

  it('retries a failed delivery, then gives up with one fixed event — no address, link or token in any record', async () => {
    const { transport, events, outbox: box } = outbox();
    transport.failures = 1;
    box.send({ to: 'anna@example.test', token: TOKEN });
    await box.settled();
    expect(transport.sent).toHaveLength(1);
    expect(events.records.at(-1)).toEqual({ level: 'info', event: VERIFICATION_MAIL_EVENTS.sent, fields: { attempt: 2 } });

    transport.failures = 3;
    box.send({ to: 'bob@example.test', token: TOKEN });
    await box.settled();
    expect(transport.sent).toHaveLength(1);
    expect(events.records.at(-1)).toEqual({ level: 'warn', event: VERIFICATION_MAIL_EVENTS.failed, fields: { attempts: 3 } });
    expect(JSON.stringify(events.records)).not.toMatch(/example\.test|TTTT|verify-email/);
  });

  it('bounds the deliveries in progress: one more is dropped and logged', async () => {
    const { transport, events, outbox: box } = outbox();
    transport.hang = true;
    box.send({ to: 'a@example.test', token: TOKEN });
    box.send({ to: 'b@example.test', token: TOKEN });
    box.send({ to: 'c@example.test', token: TOKEN });
    expect(events.records).toEqual([{ level: 'warn', event: VERIFICATION_MAIL_EVENTS.dropped }]);
    await box.onApplicationShutdown();
  });

  it('shutdown stops waiting retries and returns within the drain timeout, even with a stuck server', async () => {
    const { transport, events, outbox: box } = outbox({ retryDelaysMs: [60_000], maxPending: 5, drainTimeoutMs: 100 });
    transport.failures = 1;
    box.send({ to: 'a@example.test', token: TOKEN });
    // Let the first attempt fail and the retry start waiting.
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve));
    const started = Date.now();
    await box.onApplicationShutdown();
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(events.records).toEqual([{ level: 'warn', event: VERIFICATION_MAIL_EVENTS.failed, fields: { attempts: 1 } }]);

    // After shutdown nothing new is accepted.
    box.send({ to: 'b@example.test', token: TOKEN });
    expect(events.records.at(-1)).toEqual({ level: 'warn', event: VERIFICATION_MAIL_EVENTS.dropped });

    const stuck = outbox({ retryDelaysMs: [], maxPending: 5, drainTimeoutMs: 50 });
    stuck.transport.hang = true;
    stuck.outbox.send({ to: 'c@example.test', token: TOKEN });
    const t = Date.now();
    await stuck.outbox.onApplicationShutdown();
    expect(Date.now() - t).toBeLessThan(1_000);
  });
});

describe('password reset mail (Stage 6.5)', () => {
  it('the reset link is the configured origin, the reset page and the token in the fragment', () => {
    expect(passwordResetLink('http://localhost:5173', TOKEN)).toBe(`http://localhost:5173/reset-password#token=${TOKEN}`);
    expect(passwordResetLink('https://riftroom.example', TOKEN)).toBe(`https://riftroom.example/reset-password#token=${TOKEN}`);
  });

  it('the reset link and the password-changed notice are delivered in the background, each with its own events', async () => {
    const { transport, events, outbox: box } = outbox();
    box.sendResetLink({ to: 'reset@example.test', token: TOKEN });
    box.sendPasswordChanged({ to: 'reset@example.test' });
    expect(transport.sent).toHaveLength(0);

    await box.settled();
    expect(transport.sent).toEqual([
      {
        to: 'reset@example.test',
        subject: 'RiftRoom: відновлення пароля',
        text: expect.stringContaining(`\nhttp://localhost:5173/reset-password#token=${TOKEN}\n`),
      },
      { to: 'reset@example.test', subject: 'RiftRoom: пароль змінено', text: expect.not.stringContaining('#token=') },
    ]);
    expect(events.records).toEqual([
      { level: 'info', event: PASSWORD_RESET_MAIL_EVENTS.sent, fields: { attempt: 1 } },
      { level: 'info', event: PASSWORD_CHANGED_MAIL_EVENTS.sent, fields: { attempt: 1 } },
    ]);
  });

  it('a reset mail that cannot be delivered ends in its own fixed event, with nothing of the address or token', async () => {
    const { transport, events, outbox: box } = outbox();
    transport.failures = 3;
    box.sendResetLink({ to: 'reset@example.test', token: TOKEN });
    await box.settled();
    expect(transport.sent).toHaveLength(0);
    expect(events.records.at(-1)).toMatchObject({ level: 'warn', event: PASSWORD_RESET_MAIL_EVENTS.failed });
    expect(JSON.stringify(events.records)).not.toMatch(/reset@example|TTTT/);
  });
});
