import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AUTH_ROUTES } from '@riftroom/contracts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../../app.setup.js';
import { loadSessionCookieConfig } from '../../../platform/config/session-cookie-config.js';
import { SESSION_COOKIE_CONFIG } from '../../../platform/http/session/session.guard.js';
import { createApiLogger } from '../../../platform/observability/logger.js';
import { LoginService } from '../application/login.service.js';
import { RequestRateLimitedError } from '../application/registration-errors.js';
import { LoginController } from '../inbound/http/login.controller.js';

const TOKEN = 'a'.repeat(43);
const EMAIL = 'person@example.test';
const PASSWORD = 'synthetic password';
const login = vi.fn<LoginService['login']>();
const logout = vi.fn<LoginService['logout']>();
let app: INestApplication;
let url: string;
const logs: string[] = [];

beforeAll(async () => {
  const module = await Test.createTestingModule({
    controllers: [LoginController],
    providers: [
      { provide: LoginService, useValue: { login, logout } },
      { provide: SESSION_COOKIE_CONFIG, useValue: loadSessionCookieConfig({}) },
    ],
  }).compile();
  const logger = createApiLogger({ write: (line) => void logs.push(line) });
  app = configureApp(module.createNestApplication({ logger: false }), { logger });
  await app.listen(0, '127.0.0.1');
  url = await app.getUrl();
});

afterAll(async () => app.close());

function post(path: string, payload: object, headers: Record<string, string> = {}) {
  return fetch(url + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers },
    body: JSON.stringify(payload),
  });
}

describe('sign-in and sign-out HTTP boundaries', () => {
  it('returns the session token only in a secure cookie', async () => {
    login.mockResolvedValueOnce({ session: { token: TOKEN, sessionId: 'session', expiresAt: new Date('2030-01-01') }, emailVerified: false });
    const result = await post(AUTH_ROUTES.login, { email: EMAIL, password: PASSWORD });
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('no-store');
    expect(result.headers.get('set-cookie')).toContain(`__Host-rr_session=${TOKEN}; Path=/;`);
    expect(result.headers.get('set-cookie')).toContain('HttpOnly; Secure; SameSite=Lax');
    expect(await result.json()).toEqual({ status: 'verification_required' });
    for (const value of [EMAIL, PASSWORD, TOKEN]) expect(logs.join(' ')).not.toContain(value);
  });

  it('answers 401 or 429 without a cookie', async () => {
    login.mockResolvedValueOnce(null).mockRejectedValueOnce(new RequestRateLimitedError(4));
    const wrong = await post(AUTH_ROUTES.login, { email: EMAIL, password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toMatchObject({ error: { code: 'INVALID_CREDENTIALS' } });
    expect(wrong.headers.get('set-cookie')).toBeNull();
    const delayed = await post(AUTH_ROUTES.login, { email: EMAIL, password: PASSWORD });
    expect(delayed.status).toBe(429);
    expect(delayed.headers.get('retry-after')).toBe('4');
    expect(delayed.headers.get('set-cookie')).toBeNull();
  });

  it('clears the presented session cookie only after a successful server-side logout', async () => {
    const headers = { cookie: `__Host-rr_session=${TOKEN}` };
    logout.mockRejectedValueOnce(new Error('temporary outage')).mockResolvedValueOnce(undefined);
    const failed = await post(AUTH_ROUTES.logout, {}, headers);
    expect(failed.status).toBe(503);
    expect(failed.headers.get('set-cookie')).toBeNull();
    const revoked = await post(AUTH_ROUTES.logout, {}, headers);
    expect(revoked.status).toBe(204);
    expect(revoked.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await revoked.text()).toBe('');
    expect(logout).toHaveBeenLastCalledWith(TOKEN);
  });
});
