import { z } from 'zod';
import { ApiConfigError } from './api-config.js';

/*
 * Outgoing mail (Stage 6.3: e-mail verification). Like DATABASE_URL and REDIS_URL, separate from ApiEnvSchema: only
 * MailModule, when it is activated (RIFTROOM_AUTH_HTTP=enabled), calls loadMailConfig(). The API start-up, /api/health
 * and the demo read none of it.
 *
 * Until the mail provider is chosen (decision A-6) the only allowed mail server is a local one — Mailpit of
 * infrastructure/docker/compose.dev.yml or a test container: plain SMTP on a loopback address, no credentials. No
 * mail can leave the machine through this configuration.
 */

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

const SMTP_REQUIREMENT =
  'must be smtp://<loopback host>:<port> without credentials (127.0.0.1, localhost or [::1]) — external SMTP waits for decision A-6';
const FROM_REQUIREMENT = 'must be an e-mail address, optionally with a display name: RiftRoom <no-reply@riftroom.test>';
const ORIGIN_REQUIREMENT = 'must be an exact origin (no path): https://…, or http:// only for a loopback host';

function parseSmtpUrl(value: string): { host: string; port: number } | null {
  try {
    const url = new URL(value);
    const valid =
      url.protocol === 'smtp:' &&
      LOOPBACK_HOSTS.has(url.hostname) &&
      url.username === '' &&
      url.password === '' &&
      (url.pathname === '' || url.pathname === '/') &&
      url.search === '' &&
      url.hash === '' &&
      url.port !== '';
    // nodemailer takes the bare IPv6 address.
    return valid ? { host: url.hostname === '[::1]' ? '::1' : url.hostname, port: Number(url.port) } : null;
  } catch {
    return null;
  }
}

/** `addr@domain` or `Name <addr@domain>`: no line breaks, quotes, commas or more than one address. */
const MAIL_FROM = /^(?:[^\r\n<>",;@]{1,64} <[^\s<>",;@]+@[^\s<>",;@]+>|[^\s<>",;@]+@[^\s<>",;@]+)$/u;

function isPublicWebOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.origin !== value) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  } catch {
    return false;
  }
}

export const MailEnvSchema = z.object({
  RIFTROOM_SMTP_URL: z.string().refine((value) => parseSmtpUrl(value) !== null, { error: SMTP_REQUIREMENT }),
  RIFTROOM_MAIL_FROM: z.string().regex(MAIL_FROM, { error: FROM_REQUIREMENT }),
  RIFTROOM_PUBLIC_WEB_ORIGIN: z.string().refine(isPublicWebOrigin, { error: ORIGIN_REQUIREMENT }),
});

export interface MailConfig {
  readonly smtp: { readonly host: string; readonly port: number };
  /** The From header of every mail. */
  readonly from: string;
  /** The web application's origin: links in mails point there (`<origin>/verify-email#token=…`). */
  readonly publicWebOrigin: string;
}

export function loadMailConfig(env: Readonly<Record<string, string | undefined>>): MailConfig {
  const result = MailEnvSchema.safeParse(env);
  if (!result.success) {
    // Only the key and our own requirement text, never the value or the Zod error (as in loadApiConfig).
    const problems = result.error.issues.map((issue) => ({ key: String(issue.path[0]), requirement: issue.message }));
    throw new ApiConfigError([...new Map(problems.map((problem) => [problem.key, problem])).values()]);
  }
  const smtp = parseSmtpUrl(result.data.RIFTROOM_SMTP_URL)!;
  return Object.freeze({ smtp: Object.freeze(smtp), from: result.data.RIFTROOM_MAIL_FROM, publicWebOrigin: result.data.RIFTROOM_PUBLIC_WEB_ORIGIN });
}
