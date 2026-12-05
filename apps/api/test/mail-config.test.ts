import { describe, expect, it } from 'vitest';
import { loadApiConfig } from '../src/platform/config/api-config.js';
import { loadMailConfig } from '../src/platform/config/mail-config.js';

const VALID = {
  RIFTROOM_SMTP_URL: 'smtp://127.0.0.1:1025',
  RIFTROOM_MAIL_FROM: 'RiftRoom <no-reply@riftroom.test>',
  RIFTROOM_PUBLIC_WEB_ORIGIN: 'http://localhost:5173',
};

const problemsOf = (env: Record<string, string | undefined>): string => {
  try {
    loadMailConfig(env);
  } catch (error) {
    return (error as Error).message;
  }
  return '';
};

describe('loadMailConfig (Stage 6.3)', () => {
  it('reads a local SMTP server, the From header and the public web origin', () => {
    expect(loadMailConfig(VALID)).toEqual({
      smtp: { host: '127.0.0.1', port: 1025 },
      from: 'RiftRoom <no-reply@riftroom.test>',
      publicWebOrigin: 'http://localhost:5173',
    });
    expect(loadMailConfig({ ...VALID, RIFTROOM_SMTP_URL: 'smtp://[::1]:2525' }).smtp).toEqual({ host: '::1', port: 2525 });
    expect(loadMailConfig({ ...VALID, RIFTROOM_SMTP_URL: 'smtp://localhost:1025/' }).smtp).toEqual({ host: 'localhost', port: 1025 });
    expect(loadMailConfig({ ...VALID, RIFTROOM_MAIL_FROM: 'no-reply@riftroom.test' }).from).toBe('no-reply@riftroom.test');
    expect(loadMailConfig({ ...VALID, RIFTROOM_PUBLIC_WEB_ORIGIN: 'https://riftroom.example' }).publicWebOrigin).toBe('https://riftroom.example');
  });

  it.each([
    ['an external server (decision A-6 is open)', 'smtp://smtp.example.com:587'],
    ['a public IP address', 'smtp://203.0.113.5:25'],
    ['credentials in the URL', 'smtp://user:secret@127.0.0.1:1025'],
    ['SMTPS', 'smtps://127.0.0.1:465'],
    ['no port', 'smtp://127.0.0.1'],
    ['a path or query', 'smtp://127.0.0.1:1025/x?y=1'],
    ['not a URL', 'mailpit'],
  ])('refuses %s as RIFTROOM_SMTP_URL, naming only the key', (_case, value) => {
    const message = problemsOf({ ...VALID, RIFTROOM_SMTP_URL: value });
    expect(message).toContain('RIFTROOM_SMTP_URL: must be smtp://<loopback host>:<port> without credentials');
    expect(message).not.toContain(value);
    expect(message).not.toContain('secret');
  });

  it.each([
    ['a header injection', 'no-reply@riftroom.test\r\nBcc: eve@example.test'],
    ['two addresses', 'a@riftroom.test, b@riftroom.test'],
    ['no address', 'RiftRoom'],
  ])('refuses %s as RIFTROOM_MAIL_FROM', (_case, value) => {
    expect(problemsOf({ ...VALID, RIFTROOM_MAIL_FROM: value })).toContain('RIFTROOM_MAIL_FROM: must be an e-mail address');
  });

  it.each([
    ['plain http for a public host', 'http://riftroom.example'],
    ['a path', 'https://riftroom.example/app'],
    ['a trailing slash', 'https://riftroom.example/'],
    ['another scheme', 'javascript:alert(1)'],
  ])('refuses %s as RIFTROOM_PUBLIC_WEB_ORIGIN', (_case, value) => {
    expect(problemsOf({ ...VALID, RIFTROOM_PUBLIC_WEB_ORIGIN: value })).toContain('RIFTROOM_PUBLIC_WEB_ORIGIN: must be an exact origin');
  });

  it('names every missing key at once', () => {
    expect(problemsOf({})).toBe(
      [
        'Invalid API configuration:',
        '  - RIFTROOM_SMTP_URL: Invalid input: expected string, received undefined',
        '  - RIFTROOM_MAIL_FROM: Invalid input: expected string, received undefined',
        '  - RIFTROOM_PUBLIC_WEB_ORIGIN: Invalid input: expected string, received undefined',
      ].join('\n'),
    );
  });

  it('is not part of the API start-up configuration: loadApiConfig neither needs nor reads it', () => {
    expect(loadApiConfig({ RIFTROOM_SMTP_URL: 'not a url' })).toEqual({ port: 3000, allowedOrigins: [], authHttp: false });
  });
});
