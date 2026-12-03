import 'reflect-metadata';
import { BadRequestException, Body, Controller, Get, HttpException, type INestApplication, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorSchema, HealthResponseSchema, ReadinessResponseSchema } from '@riftroom/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PERMISSIONS_POLICY } from '../src/platform/http/security-headers.js';
import { createApiLogger } from '../src/platform/observability/logger.js';

const ALLOWED = 'https://riftroom.example';
const MARKER = 'SECRET-DETAIL-4b1e';

/** Test-only routes: a JSON endpoint and endpoints that fail in different ways. */
@Controller('http-test')
class HttpTestController {
  @Post('echo')
  echo(@Body() body: unknown): { readonly keys: number } {
    return { keys: body && typeof body === 'object' ? Object.keys(body).length : 0 };
  }

  @Get('crash')
  crash(): never {
    throw new Error(`database at 10.0.0.7 said ${MARKER}`);
  }

  @Get('bad-request')
  badRequest(): never {
    throw new BadRequestException(`field "password" = ${MARKER}`);
  }

  @Get('teapot')
  teapot(): never {
    throw new HttpException(`brewing ${MARKER}`, 418);
  }
}

@Module({ controllers: [HttpTestController] })
class HttpTestModule {}

/** Asserts an ApiError response and returns its raw body. */
async function apiError(response: Response, status: number, code: string): Promise<string> {
  expect(response.status).toBe(status);
  expect(response.headers.get('content-type')).toMatch(/application\/json/);
  const text = await response.text();
  expect(ApiErrorSchema.parse(JSON.parse(text)).error.code).toBe(code);
  return text;
}

describe('platform/http (HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  const logLines: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule, HttpTestModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }), {
      logger: createApiLogger({ write: (line: string) => void logLines.push(line) }),
      allowedOrigins: [ALLOWED, 'http://localhost:5173'],
    });
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    logLines.length = 0;
  });

  const postJson = (path: string, body: string, headers: Record<string, string> = { Origin: ALLOWED }) =>
    fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body });

  describe('existing contract', () => {
    it('GET /api/health is unchanged: 200 with the health contract', async () => {
      const response = await fetch(`${baseUrl}/api/health`);
      expect(response.status).toBe(200);
      expect(HealthResponseSchema.parse(await response.json())).toEqual({ status: 'ok', service: 'riftroom-api' });
    });

    it('GET /api/health/ready keeps its readiness contract (not an ApiError): 503 with both stores inactive, not cached', async () => {
      const response = await fetch(`${baseUrl}/api/health/ready`, { headers: { Origin: 'https://evil.example' } });
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(ReadinessResponseSchema.parse(await response.json())).toEqual({
        status: 'not_ready',
        service: 'riftroom-api',
        checks: { postgres: 'inactive', redis: 'inactive' },
      });
    });

    it('a state-changing request to a health route is not served: 404 when allowed, 403 when the Origin is foreign', async () => {
      await apiError(await postJson('/api/health/ready', '{}'), 404, 'NOT_FOUND');
      await apiError(await postJson('/api/health/ready', '{}', { Origin: 'https://evil.example' }), 403, 'FORBIDDEN');
    });

    it('routes stay under the /api prefix', async () => {
      await apiError(await fetch(`${baseUrl}/health`), 404, 'NOT_FOUND');
    });
  });

  describe('security headers (Helmet)', () => {
    it('are sent on every response, without a CSP and without X-Powered-By', async () => {
      for (const response of [await fetch(`${baseUrl}/api/health`), await fetch(`${baseUrl}/api/nope`)]) {
        const { headers } = response;
        expect(headers.get('x-content-type-options')).toBe('nosniff');
        expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
        expect(headers.get('x-frame-options')).toBe('DENY');
        expect(headers.get('permissions-policy')).toBe(PERMISSIONS_POLICY);
        expect(headers.get('strict-transport-security')).toMatch(/^max-age=\d+/);
        expect(headers.get('cross-origin-resource-policy')).toBe('same-origin');
        expect(headers.get('x-powered-by')).toBeNull();
        expect(headers.get('content-security-policy')).toBeNull();
      }
    });
  });

  describe('global error filter → ApiError', () => {
    it('an unknown route: 404 NOT_FOUND, without echoing the path or query', async () => {
      const text = await apiError(await fetch(`${baseUrl}/api/does-not-exist?token=${MARKER}`), 404, 'NOT_FOUND');
      expect(text).not.toMatch(/does-not-exist|token|SECRET/);
    });

    it('an unexpected error: 500 INTERNAL with a fixed message; the log has its type only', async () => {
      const text = await apiError(await fetch(`${baseUrl}/api/http-test/crash`), 500, 'INTERNAL');
      expect(JSON.parse(text)).toEqual({ error: { code: 'INTERNAL', message: 'Something went wrong.' } });
      const logs = logLines.join('\n');
      expect(logs).toContain('"msg":"request failed"');
      expect(logs).toContain('"type":"Error"');
      expect(logs).not.toMatch(/SECRET|10\.0\.0\.7|stack/);
      expect(text).not.toMatch(/SECRET|10\.0\.0\.7|stack/);
    });

    it("an HttpException: its status maps to a code, but its own message is never sent", async () => {
      const text = await apiError(await fetch(`${baseUrl}/api/http-test/bad-request`), 400, 'BAD_REQUEST');
      expect(text).not.toMatch(/SECRET|password/);
    });

    it('a 4xx status without a code of its own becomes 400 BAD_REQUEST', async () => {
      const text = await apiError(await fetch(`${baseUrl}/api/http-test/teapot`), 400, 'BAD_REQUEST');
      expect(text).not.toContain('brewing');
    });

    it('error responses are not cached', async () => {
      expect((await fetch(`${baseUrl}/api/nope`)).headers.get('cache-control')).toBe('no-store');
    });
  });

  describe('Origin guard (state-changing requests)', () => {
    it('lets an allowlisted Origin through', async () => {
      const response = await postJson('/api/http-test/echo', '{"a":1}', { Origin: 'http://localhost:5173' });
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ keys: 1 });
    });

    it('lets a request without Origin through only with Sec-Fetch-Site: same-origin', async () => {
      expect((await postJson('/api/http-test/echo', '{}', { 'Sec-Fetch-Site': 'same-origin' })).status).toBe(201);
    });

    it.each([
      ['a foreign Origin', { Origin: 'https://evil.example' }],
      ['an allowlisted host with another scheme', { Origin: 'http://riftroom.example' }],
      ['Origin: null', { Origin: 'null' }],
      ['two Origin values', { Origin: `${ALLOWED}, https://evil.example` }],
      ['a foreign Origin claiming same-origin fetch metadata', { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' }],
      ['no Origin and a cross-site request', { 'Sec-Fetch-Site': 'cross-site' }],
      ['neither Origin nor Sec-Fetch-Site', {}],
    ])('rejects %s with 403 FORBIDDEN', async (_case, headers) => {
      await apiError(await postJson('/api/http-test/echo', '{}', headers), 403, 'FORBIDDEN');
    });

    it.each(['PUT', 'PATCH', 'DELETE'])('checks %s too (also on routes that do not exist)', async (method) => {
      await apiError(await fetch(`${baseUrl}/api/health`, { method, headers: { Origin: 'https://evil.example' } }), 403, 'FORBIDDEN');
      await apiError(await fetch(`${baseUrl}/api/health`, { method, headers: { Origin: ALLOWED } }), 404, 'NOT_FOUND');
    });

    it('leaves GET and HEAD alone, whatever the Origin', async () => {
      expect((await fetch(`${baseUrl}/api/health`, { headers: { Origin: 'https://evil.example' } })).status).toBe(200);
      expect((await fetch(`${baseUrl}/api/health`, { method: 'HEAD', headers: { Origin: 'https://evil.example' } })).status).toBe(200);
    });

    it('rejects before reading the body: an oversized body from a foreign Origin is 403, not 413', async () => {
      await apiError(await postJson('/api/http-test/echo', JSON.stringify({ a: 'x'.repeat(2_000_000) }), { Origin: 'https://evil.example' }), 403, 'FORBIDDEN');
    });

    it('a rejected request still gets its request log record', async () => {
      await postJson('/api/http-test/echo', '{}', { Origin: 'https://evil.example' });
      await expect.poll(() => logLines.some((line) => line.includes('"statusCode":403'))).toBe(true);
    });
  });

  describe('body limits', () => {
    it('accepts JSON up to 1 MB', async () => {
      const body = JSON.stringify({ a: 'x'.repeat(1_000_000) });
      expect(body.length).toBeLessThan(1024 * 1024);
      expect((await postJson('/api/http-test/echo', body)).status).toBe(201);
    });

    it('answers JSON above 1 MB with 413 PAYLOAD_TOO_LARGE', async () => {
      await apiError(await postJson('/api/http-test/echo', JSON.stringify({ a: 'x'.repeat(1_100_000) })), 413, 'PAYLOAD_TOO_LARGE');
    });

    it('answers a URL-encoded body above 16 kB with 413 PAYLOAD_TOO_LARGE', async () => {
      const response = await fetch(`${baseUrl}/api/http-test/echo`, {
        method: 'POST',
        headers: { Origin: ALLOWED, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `a=${'x'.repeat(20_000)}`,
      });
      await apiError(response, 413, 'PAYLOAD_TOO_LARGE');
    });

    it('answers malformed JSON with 400 BAD_REQUEST, without echoing the input', async () => {
      const text = await apiError(await postJson('/api/http-test/echo', `{"a": ${MARKER}`), 400, 'BAD_REQUEST');
      expect(text).not.toMatch(/SECRET|Unexpected|JSON/);
    });
  });
});
