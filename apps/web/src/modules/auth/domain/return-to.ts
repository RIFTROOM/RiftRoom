/*
 * `?returnTo=` — where sign-in sends the user back. It comes from the URL, so it is untrusted input:
 * only a path of this app is accepted (no open redirect — OWASP "Unvalidated Redirects"), never a
 * scheme, a host, a protocol-relative `//host`, a backslash trick (`/\host`) or control characters.
 * The Auth pages themselves are refused too, so a sign-in never loops back into a form.
 */

export const DEFAULT_RETURN_TO = '/';
const MAX_LENGTH = 512;
const AUTH_PATHS = new Set(['/login', '/register', '/verify', '/verify-email', '/forgot-password', '/reset-password']);
const BASE = 'https://riftroom.invalid';

function isUnsafeCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return code <= 0x1f || code === 0x7f || character === '\\';
}

export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw || raw.length > MAX_LENGTH) return DEFAULT_RETURN_TO;
  // Only an absolute path; a second "/" or "\" right after the first would be read as a host.
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return DEFAULT_RETURN_TO;
  // Control characters (incl. tab / newline, which URL parsers silently drop) and backslashes anywhere.
  if ([...raw].some(isUnsafeCharacter)) return DEFAULT_RETURN_TO;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return DEFAULT_RETURN_TO;
  }
  if (url.origin !== BASE) return DEFAULT_RETURN_TO;
  if (AUTH_PATHS.has(url.pathname.replace(/\/+$/, '') || '/')) return DEFAULT_RETURN_TO;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** `/login?returnTo=%2Fmusic` — or plain `/login` when the user should simply come back home. */
export function withReturnTo(path: string, returnTo: string | null | undefined): string {
  const safe = sanitizeReturnTo(returnTo);
  return safe === DEFAULT_RETURN_TO ? path : `${path}?${new URLSearchParams({ returnTo: safe }).toString()}`;
}
