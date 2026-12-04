import { Module } from '@nestjs/common';
import { loadSessionCookieConfig } from '../../config/session-cookie-config.js';
import { SESSION_COOKIE_CONFIG } from './session.guard.js';

/** The environment SessionCookieModule reads (`process.env`; replaced in tests). */
export const SESSION_COOKIE_ENV = Symbol('SESSION_COOKIE_ENV');

/**
 * The session cookie configuration, validated when the module is activated (the `auth` module imports it).
 * An invalid value fails the activation with ApiConfigError, naming the key but never the value.
 */
@Module({
  providers: [
    { provide: SESSION_COOKIE_ENV, useValue: process.env },
    {
      provide: SESSION_COOKIE_CONFIG,
      inject: [SESSION_COOKIE_ENV],
      useFactory: (env: Readonly<Record<string, string | undefined>>) => loadSessionCookieConfig(env),
    },
  ],
  exports: [SESSION_COOKIE_CONFIG],
})
export class SessionCookieModule {}
