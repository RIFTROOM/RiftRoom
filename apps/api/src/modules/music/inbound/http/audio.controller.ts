import { pipeline } from 'node:stream/promises';
import type { Writable } from 'node:stream';
import { Controller, Get, Inject, Param, Req, Res, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../../../platform/http/session/session.guard.js';
import { EVENT_LOG, type EventLog } from '../../../../shared/event-log.js';
import { LocalAudioDelivery } from '../../application/local-audio-delivery.service.js';
import { AudioObjectMissingError, type AudioStream } from '../../application/ports/audio-storage.port.js';
import { parseRange } from '../../domain/byte-range.js';
import { TrackNotFoundError } from '../../domain/track.js';
import { found, validId } from './music.controller.js';

interface AudioRequest {
  readonly method: string;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

interface AudioResponse extends Writable {
  statusCode: number;
  setHeader(name: string, value: string | number): unknown;
}

const header = (value: string | string[] | undefined) => (Array.isArray(value) ? value.join(', ') : value);

/**
 * GET / HEAD /api/music/tracks/:trackId/audio — the bytes of a local-audio track (Stage 8.1) with HTTP Range, which is
 * what makes seeking work: `<audio>` asks for the bytes from the new position on. 200 whole, 206 one range, 416 a range
 * past the end, 304 for the same ETag; 401 without a session, 404 for a track that is unknown or withdrawn.
 *
 * The session and the availability are checked on every request; the browser may keep a copy but asks again before using
 * it (`private, no-cache`). `nosniff` comes with the platform's headers, so the type is exactly the imported file's.
 */
@Controller('music')
@UseGuards(SessionGuard)
export class AudioController {
  constructor(
    @Inject(LocalAudioDelivery) private readonly delivery: LocalAudioDelivery,
    @Inject(EVENT_LOG) private readonly events: EventLog,
  ) {}

  @Get('tracks/:trackId/audio')
  async audio(@Param('trackId') trackId: string, @Req() request: AudioRequest, @Res() response: AudioResponse): Promise<void> {
    const audio = await found(() => this.delivery.find(validId(trackId)));
    response.setHeader('Cache-Control', 'private, no-cache');
    response.setHeader('Accept-Ranges', 'bytes');
    response.setHeader('ETag', audio.etag);
    if (header(request.headers['if-none-match'])?.split(',').some((tag) => tag.trim() === audio.etag)) {
      response.statusCode = 304;
      response.end();
      return;
    }
    response.setHeader('Content-Type', audio.mimeType);

    // A range of another version of the file would not fit what the browser already has: then the whole file.
    const ifRange = header(request.headers['if-range']);
    const wanted = parseRange(ifRange === undefined || ifRange === audio.etag ? header(request.headers.range) : undefined, audio.size);
    if (wanted.kind === 'unsatisfiable') {
      response.statusCode = 416;
      response.setHeader('Content-Range', `bytes */${audio.size}`);
      response.setHeader('Content-Length', 0);
      response.end();
      return;
    }
    const range = wanted.kind === 'partial' ? wanted.range : undefined;
    // Opened before the headers are sent, so a file that is gone is still a proper 404.
    const stream =
      request.method === 'HEAD'
        ? null
        : await found(() => audio.open(range).catch((error: unknown) => Promise.reject(error instanceof AudioObjectMissingError ? new TrackNotFoundError() : error)));
    response.statusCode = range ? 206 : 200;
    if (range) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${audio.size}`);
    response.setHeader('Content-Length', range ? range.end - range.start + 1 : audio.size);
    if (!stream) {
      response.end();
      return;
    }
    await this.send(stream, response);
  }

  /**
   * GET / HEAD /api/music/tracks/:trackId/cover?v= — the cover picture; 404 for a track without one. Its address changes
   * with the picture (`v`, TrackDto.coverUrl), so the browser may keep it for a day without asking again.
   */
  @Get('tracks/:trackId/cover')
  async cover(@Param('trackId') trackId: string, @Req() request: AudioRequest, @Res() response: AudioResponse): Promise<void> {
    const cover = await found(() => this.delivery.findCover(validId(trackId)));
    response.setHeader('Cache-Control', 'private, max-age=86400');
    response.setHeader('ETag', cover.etag);
    if (header(request.headers['if-none-match'])?.split(',').some((tag) => tag.trim() === cover.etag)) {
      response.statusCode = 304;
      response.end();
      return;
    }
    const stream =
      request.method === 'HEAD'
        ? null
        : await found(() => cover.open().catch((error: unknown) => Promise.reject(error instanceof AudioObjectMissingError ? new TrackNotFoundError() : error)));
    response.setHeader('Content-Type', cover.mimeType);
    response.setHeader('Content-Length', cover.size);
    if (stream) await this.send(stream, response);
    else response.end();
  }

  private async send(stream: AudioStream, response: AudioResponse): Promise<void> {
    try {
      await pipeline(stream, response);
    } catch (error) {
      // The listener went away — a seek, the next track, a closed tab: normal, and `pipeline` has closed the file.
      if (isAbandoned(error)) return;
      // Anything else: the response is already cut short by `pipeline`; the player sees a network error and can retry.
      this.events.error('music.audio_stream_failed');
    }
  }
}

function isAbandoned(error: unknown): boolean {
  return error instanceof Error && 'code' in error && ['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET', 'EPIPE'].includes(String(error.code));
}
