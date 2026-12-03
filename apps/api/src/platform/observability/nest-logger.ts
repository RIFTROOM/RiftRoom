import type { LoggerService } from '@nestjs/common';
import type { Logger } from 'pino';

/*
 * Nest's own log calls carry free-form input: error messages, stacks, causes, objects, extra arguments.
 * Passing any of it to Pino would bypass `redact` (a secret inside a message string is not a field), so
 * this adapter forwards **none** of it. A record is built only from values defined here:
 *
 * - two start-up messages, allowed by exact (context, message) match — no prefixes or patterns;
 * - warnings, errors and fatal errors as a fixed event code and text, whatever Nest passed;
 * - the context, only when it is one of the known Nest contexts below.
 *
 * Every other informational, debug or verbose message is dropped: its content cannot be verified.
 */

type EventLevel = 'info' | 'warn' | 'error' | 'fatal';

interface NestEvent {
  readonly level: EventLevel;
  readonly event: string;
  readonly msg: string;
}

const ALLOWED_INFO: readonly (NestEvent & { readonly context: string })[] = [
  { level: 'info', context: 'NestFactory', event: 'nest.starting', msg: 'Starting Nest application...' },
  { level: 'info', context: 'NestApplication', event: 'nest.started', msg: 'Nest application successfully started' },
];

const PROBLEMS = {
  warn: { level: 'warn', event: 'nest.warning', msg: 'Nest reported a warning' },
  error: { level: 'error', event: 'nest.error', msg: 'Nest reported an error' },
  fatal: { level: 'fatal', event: 'nest.fatal', msg: 'Nest reported a fatal error' },
} as const satisfies Record<string, NestEvent>;

/** Contexts Nest itself uses (class names), safe to keep as a short label. Anything else is dropped. */
const SAFE_CONTEXTS: ReadonlySet<string> = new Set([
  'NestFactory',
  'NestApplication',
  'InstanceLoader',
  'RoutesResolver',
  'RouterExplorer',
  'ExceptionsHandler',
  'ExceptionHandler',
  'RouterExceptionFilters',
  'RouterResponseController',
  'MiddlewareModule',
  'PackageLoader',
]);

/** Nest passes the context as the last string argument; only an exact, known one is kept. */
function safeContext(optional: readonly unknown[]): string | undefined {
  const last = optional.at(-1);
  return typeof last === 'string' && SAFE_CONTEXTS.has(last) ? last : undefined;
}

export class PinoNestLogger implements LoggerService {
  constructor(private readonly logger: Logger) {}

  log(message: unknown, ...optional: unknown[]): void {
    const context = safeContext(optional);
    const allowed = ALLOWED_INFO.find((entry) => entry.context === context && entry.msg === message);
    if (allowed) this.write(allowed, context);
  }

  warn(_message: unknown, ...optional: unknown[]): void {
    this.write(PROBLEMS.warn, safeContext(optional));
  }

  error(_message: unknown, ...optional: unknown[]): void {
    this.write(PROBLEMS.error, safeContext(optional));
  }

  fatal(_message: unknown, ...optional: unknown[]): void {
    this.write(PROBLEMS.fatal, safeContext(optional));
  }

  /** Dropped: free-form diagnostics (and below the `info` level anyway). */
  debug(_message: unknown, ..._optional: unknown[]): void {}

  /** Dropped: free-form diagnostics (and below the `info` level anyway). */
  verbose(_message: unknown, ..._optional: unknown[]): void {}

  private write({ level, event, msg }: NestEvent, context: string | undefined): void {
    this.logger[level](context === undefined ? { event } : { event, context }, msg);
  }
}
