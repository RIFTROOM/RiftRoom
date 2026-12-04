import { randomUUIDv7 } from 'node:crypto';
import { Injectable, Module } from '@nestjs/common';
import { CLOCK, type Clock } from '../../shared/clock.js';
import { ID_GENERATOR, type IdGenerator } from '../../shared/id-generator.js';

/** The system clock. */
@Injectable()
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** UUIDv7 from node:crypto (time-ordered, 74 random bits; ARCHITECTURE §5.5). */
@Injectable()
export class UuidV7IdGenerator implements IdGenerator {
  next(): string {
    return randomUUIDv7();
  }
}

/**
 * The shared-kernel ports Clock and IdGenerator with their system implementations. Needs no database, Redis or
 * configuration; modules import it in their composition root and tests replace the tokens.
 */
@Module({
  providers: [
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: UuidV7IdGenerator },
  ],
  exports: [CLOCK, ID_GENERATOR],
})
export class RuntimeModule {}
