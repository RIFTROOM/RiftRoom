import type { IncomingMessage, ServerResponse } from 'node:http';
import { type INestApplication, NotFoundException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Logger } from 'pino';
import { ApiExceptionFilter } from './api-exception.filter.js';
import { JSON_BODY_LIMIT, URLENCODED_BODY_LIMIT } from './body-limits.js';
import { originGuard } from './origin-guard.js';
import { securityHeaders } from './security-headers.js';

/** The URL prefix of every API route (`/api/health`, later `/api/users/…`). Unchanged since Stage 1. */
export const API_PREFIX = 'api';

export interface HttpSetupOptions {
  readonly logger: Logger;
  /** RIFTROOM_ALLOWED_ORIGINS (platform/config). */
  readonly allowedOrigins: readonly string[];
}

/**
 * A path outside `/api` is answered by the global filter (404 `NOT_FOUND` ApiError) instead of Express's
 * default HTML page, which echoes the path. Nest's own not-found handler covers unknown routes under `/api`.
 */
function onlyUnderApiPrefix(request: IncomingMessage, _response: ServerResponse, next: (error?: unknown) => void): void {
  const path = (request.url ?? '').split('?', 1)[0] ?? '';
  next(path === `/${API_PREFIX}` || path.startsWith(`/${API_PREFIX}/`) ? undefined : new NotFoundException());
}

/**
 * The HTTP layer of the API (ARCHITECTURE §5.4 `platform/http`), in request order: security headers →
 * Origin guard (before any body is read) → paths outside `/api` → body parsers with limits → routes under
 * `/api` → the global error filter. Must run before `app.init()` / `listen()`: Nest then keeps these parsers instead of
 * registering its own defaults.
 */
export function configureHttp(app: INestApplication, { logger, allowedOrigins }: HttpSetupOptions): void {
  app.use(securityHeaders());
  app.use(originGuard(allowedOrigins));
  app.use(onlyUnderApiPrefix);
  const express = app as NestExpressApplication;
  express.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  express.useBodyParser('urlencoded', { limit: URLENCODED_BODY_LIMIT, extended: false });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ApiExceptionFilter(logger));
}
