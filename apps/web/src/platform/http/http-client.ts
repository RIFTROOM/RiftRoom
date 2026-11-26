export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Minimal structural type so the platform layer does not depend on a schema library. */
export interface ResponseSchema<T> {
  parse(data: unknown): T;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`HTTP ${status} for ${path}`);
    this.name = 'HttpError';
  }
}

export interface HttpClient {
  getJson<T>(path: string, schema: ResponseSchema<T>): Promise<T>;
}

export function createHttpClient(options: {
  baseUrl: string;
  fetch?: FetchLike | undefined;
  /** Aborts every in-flight and future request (the app passes its lifetime signal). */
  signal?: AbortSignal | undefined;
}): HttpClient {
  const doFetch: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));

  return {
    async getJson(path, schema) {
      const response = await doFetch(`${options.baseUrl}${path}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });
      if (!response.ok) {
        throw new HttpError(response.status, path);
      }
      return schema.parse(await response.json());
    },
  };
}
