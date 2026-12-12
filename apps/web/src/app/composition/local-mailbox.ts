const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * The address of the local mail catcher (Mailpit) as it may be shown to a developer: an http(s) origin on this very
 * machine, without credentials, path or query. Anything else — unset, malformed, another host — is no address at all.
 * Used by the local-API composition only, so nothing of it reaches a build.
 */
export function localMailbox(value: string | undefined): string | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const { protocol, hostname, username, password, origin } = new URL(value);
  if (!/^https?:$/.test(protocol) || !LOOPBACK.has(hostname) || username !== '' || password !== '') return undefined;
  return origin;
}
