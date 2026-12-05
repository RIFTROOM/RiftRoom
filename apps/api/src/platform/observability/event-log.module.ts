import { type DynamicModule, Module } from '@nestjs/common';
import type { Logger } from 'pino';
import { EVENT_LOG, type EventFields, type EventLog } from '../../shared/event-log.js';

/** EventLog over the API's Pino logger: `{ event, ...fields }` with the event name as the message. */
export class PinoEventLog implements EventLog {
  constructor(private readonly logger: Logger) {}

  info(event: string, fields: EventFields = {}): void {
    this.logger.info({ ...fields, event }, event);
  }

  warn(event: string, fields: EventFields = {}): void {
    this.logger.warn({ ...fields, event }, event);
  }

  error(event: string, fields: EventFields = {}): void {
    this.logger.error({ ...fields, event }, event);
  }
}

/**
 * Makes EVENT_LOG available everywhere (a global module), over the logger the API writes its other records with.
 * Registered once, by AppModule.forRoot (src/main.ts); tests register it with their own logger.
 */
@Module({})
export class EventLogModule {
  static forRoot(logger: Logger): DynamicModule {
    return { module: EventLogModule, global: true, providers: [{ provide: EVENT_LOG, useValue: new PinoEventLog(logger) }], exports: [EVENT_LOG] };
  }
}
