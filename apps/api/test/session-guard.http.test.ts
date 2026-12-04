import 'reflect-metadata';
import { Controller, Get, type INestApplication, Module, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SECURE_SESSION_COOKIE } from '../src/platform/config/session-cookie-config.js';
import { CurrentUser } from '../src/platform/http/session/current-user.decorator.js';
import { SESSION_COOKIE_CONFIG, SessionGuard } from '../src/platform/http/session/session.guard.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { SESSION_VALIDATOR, type AuthenticatedSession, type SessionValidator } from '../src/shared/session-validator.js';

const VALID = 'VmFsaWQtc2Vzc2lvbi10b2tlbi1mb3ItdGhlLWd1YXJk';
const REVOKED = 'UmV2b2tlZC1zZXNzaW9uLXRva2VuLWZvci10aGUtZ3Vh';
const BROKEN = 'QnJva2VuLWRhdGFiYXNlLXRva2VuLWZvci10aGUtZ3Vh';
const SESSION: AuthenticatedSession = { userId: '0193f5a0-0000-7000-8000-000000000001', sessionId: '0193f5a0-0000-7000-8000-000000000002' };

/** A validator that knows one token; the BROKEN token makes it fail like an unreachable database. */
class FakeValidator implements SessionValidator {
  readonly seen: string[] = [];

  validate(token: string): Promise<AuthenticatedSession | null> {
    this.seen.push(token);
    if (token === BROKEN) return Promise.reject(new Error(`database at 10.0.0.7 is down, token ${token}`));
    return Promise.resolve(token === VALID ? SESSION : null);
  }
}
const validator = new FakeValidator();

@Controller('session-test')
class SessionTestController {
  @Get('me')
  @UseGuards(SessionGuard)
  me(@CurrentUser() session: AuthenticatedSession): AuthenticatedSession {
    return session;
  }

  /** @CurrentUser without the guard: a programming error, answered with 500. */
  @Get('unguarded')
  unguarded(@CurrentUser() session: AuthenticatedSession): AuthenticatedSession {
    return session;
  }
}

@Module({
  controllers: [SessionTestController],
  providers: [
    { provide: SESSION_VALIDATOR, useValue: validator },
    { provide: SESSION_COOKIE_CONFIG, useValue: { name: SECURE_SESSION_COOKIE, secure: true } },
  ],
})
class SessionTestModule {}

async function expectError(response: Response, status: number, code: string): Promise<string> {
  expect(response.status).toBe(status);
  const text = await response.text();
  expect(ApiErrorSchema.parse(JSON.parse(text)).error.code).toBe(code);
  return text;
}

describe('SessionGuard and @CurrentUser (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const logLines: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, SessionTestModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }), {
      logger: createApiLogger({ write: (line: string) => void logLines.push(line) }),
      allowedOrigins: [],
    });
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    logLines.length = 0;
    validator.seen.length = 0;
  });

  const get = (path: string, cookie?: string) => fetch(`${baseUrl}/api/session-test/${path}`, { headers: cookie === undefined ? {} : { Cookie: cookie } });

  it('a valid session cookie lets the request through; the handler gets exactly { userId, sessionId }', async () => {
    const response = await get('me', `theme=dark; __Host-rr_session=${VALID}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(SESSION);
    expect(validator.seen).toEqual([VALID]);
  });

  it.each([
    ['no cookie at all', undefined],
    ['another cookie only', 'theme=dark'],
    ['the development cookie name', `rr_session=${VALID}`],
    ['an unknown or revoked token', `__Host-rr_session=${REVOKED}`],
    ['two session cookies (tossing)', `__Host-rr_session=${VALID}; __Host-rr_session=${REVOKED}`],
  ])('401 UNAUTHENTICATED with %s', async (_case, cookie) => {
    await expectError(await get('me', cookie), 401, 'UNAUTHENTICATED');
  });

  it('the validator failing (database unreachable) is 503, never a pass — and nothing of it is logged or sent', async () => {
    const text = await expectError(await get('me', `__Host-rr_session=${BROKEN}`), 503, 'SERVICE_UNAVAILABLE');
    const everything = `${text}\n${logLines.join('\n')}`;
    expect(everything).not.toContain(BROKEN);
    expect(everything).not.toContain('10.0.0.7');
  });

  it('no response or log line contains the token', async () => {
    for (const cookie of [`__Host-rr_session=${VALID}`, `__Host-rr_session=${REVOKED}`]) {
      const response = await get('me', cookie);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(await response.text()).not.toMatch(/VmFsaWQt|UmV2b2tlZC/);
    }
    await expect.poll(() => logLines.length).toBeGreaterThanOrEqual(2);
    expect(logLines.join('\n')).not.toMatch(/VmFsaWQt|UmV2b2tlZC|rr_session/);
  });

  it('@CurrentUser without SessionGuard answers 500 instead of running the handler without a user', async () => {
    await expectError(await get('unguarded', `__Host-rr_session=${VALID}`), 500, 'INTERNAL');
  });

  it('public routes stay public: /api/health needs no session', async () => {
    expect((await fetch(`${baseUrl}/api/health`)).status).toBe(200);
  });
});
