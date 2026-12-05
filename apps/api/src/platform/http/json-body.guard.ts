import { type CanActivate, type ExecutionContext, Injectable, UnsupportedMediaTypeException } from '@nestjs/common';

/** `application/json`, with optional parameters (`; charset=utf-8`), in any letter case. */
const JSON_MEDIA_TYPE = /^application\/json\s*(?:;|$)/i;

/**
 * Lets a request through only with a JSON body (`Content-Type: application/json`) — 415 UNSUPPORTED_MEDIA_TYPE
 * otherwise. For endpoints that change state from a browser (SECURITY §4): a cross-site HTML form can send only
 * form encodings and text/plain, never JSON, without a CORS preflight.
 */
@Injectable()
export class JsonBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const contentType = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined> }>().headers['content-type'];
    if (typeof contentType !== 'string' || !JSON_MEDIA_TYPE.test(contentType)) throw new UnsupportedMediaTypeException();
    return true;
  }
}
