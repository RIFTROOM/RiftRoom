import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { createApiLogger } from '../src/platform/observability/logger.js';
import { UNMATCHED_ROUTE } from '../src/platform/observability/request-logging.js';

/*
 * Real HTTP requests against the real app; the logger writes into `lines`, so the tests read the exact
 * JSON that would go to stdout. Every request carries secret markers in the query, path, headers,
 * cookies and body — none of them may appear in any log line.
 */
const MARKERS = ['QUERY-MARKER-7f3a', 'AUTH-MARKER-91c2', 'COOKIE-MARKER-0b5e', 'APIKEY-MARKER-d4e8', 'BODY-MARKER-62aa', 'PATH-MARKER-3c19'];

const lines: string[] = [];
const records = () => lines.map((line) => JSON.parse(line) as Record<string, unknown>);

/** The record is written on `finish`, which can land just after the client has the response. */
async function waitForRecords(count: number) {
  for (let attempt = 0; lines.length < count && attempt < 50; attempt += 1) await new Promise((resolve) => setImmediate(resolve));
  expect(lines).toHaveLength(count);
  return records();
}

const secretHeaders = {
  authorization: `Bearer ${MARKERS[1]}`,
  cookie: `sid=${MARKERS[2]}`,
  'x-api-key': MARKERS[3]!,
};

describe('request logging (structured JSON, Stage 5.1b)', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }), { logger: createApiLogger({ write: (line: string) => void lines.push(line) }) });
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    lines.length = 0;
  });

  it('writes exactly one JSON record per completed request: method, route template, status, duration', async () => {
    const response = await fetch(`${baseUrl}/api/health?token=${MARKERS[0]}`, { headers: secretHeaders });
    expect(response.status).toBe(200);
    // /api/health itself is unchanged.
    expect(await response.json()).toEqual({ status: 'ok', service: 'riftroom-api' });

    const [record] = await waitForRecords(1);
    expect(record).toEqual({
      level: 'info',
      time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
      service: 'riftroom-api',
      http: { method: 'GET', route: '/api/health', statusCode: 200, durationMs: expect.any(Number) },
      msg: 'request completed',
    });
    expect((record!.http as { durationMs: number }).durationMs).toBeGreaterThanOrEqual(0);
  });

  it('an unmatched path is logged as a safe placeholder, never as the raw URL', async () => {
    const response = await fetch(`${baseUrl}/api/users/${MARKERS[5]}?q=${MARKERS[0]}`, { headers: secretHeaders });
    expect(response.status).toBe(404);

    const [record] = await waitForRecords(1);
    expect(record!.http).toEqual({ method: 'GET', route: UNMATCHED_ROUTE, statusCode: 404, durationMs: expect.any(Number) });
  });

  it('a request with a body logs no body, and an unusual method is not echoed', async () => {
    // Same-origin fetch metadata: the requests pass the Origin guard (platform/http) and reach routing.
    const post = await fetch(`${baseUrl}/api/health`, {
      method: 'POST',
      headers: { ...secretHeaders, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
      body: JSON.stringify({ password: MARKERS[4] }),
    });
    expect(post.status).toBe(404);
    const custom = await fetch(`${baseUrl}/api/health`, { method: 'PROPFIND', headers: { ...secretHeaders, 'sec-fetch-site': 'same-origin' } });
    expect(custom.status).toBe(404);

    const [first, second] = await waitForRecords(2);
    expect(first!.http).toMatchObject({ method: 'POST', route: UNMATCHED_ROUTE, statusCode: 404 });
    expect(second!.http).toMatchObject({ method: 'OTHER', route: UNMATCHED_ROUTE, statusCode: 404 });
  });

  it('no log line carries a secret marker, a header, a cookie, the query or a body', async () => {
    await fetch(`${baseUrl}/api/health?token=${MARKERS[0]}`, { headers: secretHeaders });
    await fetch(`${baseUrl}/api/${MARKERS[5]}`, { method: 'POST', headers: secretHeaders, body: MARKERS[4] });
    await waitForRecords(2);

    const output = lines.join('');
    for (const marker of MARKERS) expect(output).not.toContain(marker);
    for (const field of ['authorization', 'cookie', 'x-api-key', 'headers', 'url', 'query', 'body', 'remoteAddress']) {
      expect(output.toLowerCase()).not.toContain(`"${field.toLowerCase()}"`);
    }
  });
});
