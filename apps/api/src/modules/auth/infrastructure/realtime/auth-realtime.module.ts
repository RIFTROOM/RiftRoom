import { Inject, Injectable, Module } from '@nestjs/common';
import { REALTIME_BROKER, type RealtimeBroker } from '../../../../platform/realtime/realtime-broker.js';
import { RedisModule } from '../../../../platform/redis/redis.module.js';
import { RedisService } from '../../../../platform/redis/redis.service.js';
import { AuthHttpModule } from '../../auth-http.module.js';

/**
 * The broker of the realtime endpoint: the application's Redis client plus a publisher / subscriber pair, which
 * RedisService opens now and closes at shutdown.
 */
@Injectable()
class RedisRealtimeBroker implements RealtimeBroker {
  readonly commands: RealtimeBroker['commands'];
  readonly publisher: RealtimeBroker['publisher'];
  readonly subscriber: RealtimeBroker['subscriber'];

  constructor(@Inject(RedisService) redis: RedisService) {
    const { publisher, subscriber } = redis.createPubSub();
    this.commands = redis.client;
    this.publisher = publisher;
    this.subscriber = subscriber;
  }
}

/**
 * What the realtime endpoint needs from `auth` (Stage 7.1), passed to RealtimeModule.forRoot by AppModule: the
 * SessionValidator and the session cookie configuration of the handshake (exported by AuthHttpModule — the same
 * instances as the HTTP endpoints'), and the Redis broker. Redis is activated here, in a module's infrastructure,
 * exactly as for the session cache (rule B7); platform/realtime never imports platform/redis.
 */
@Module({
  imports: [AuthHttpModule, RedisModule],
  providers: [{ provide: REALTIME_BROKER, useClass: RedisRealtimeBroker }],
  exports: [AuthHttpModule, REALTIME_BROKER],
})
export class AuthRealtimeModule {}
