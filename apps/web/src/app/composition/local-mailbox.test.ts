import { describe, expect, it } from 'vitest';
import { localMailbox } from './local-mailbox';

describe('localMailbox', () => {
  it.each([
    ['http://127.0.0.1:8025', 'http://127.0.0.1:8025'],
    ['http://localhost:8025/', 'http://localhost:8025'],
    ['http://[::1]:8025', 'http://[::1]:8025'],
    ['http://localhost:8025/view/some-id?token=x#y', 'http://localhost:8025'],
  ])('%s → %s', (value, origin) => expect(localMailbox(value)).toBe(origin));

  it.each([
    undefined,
    '',
    'localhost:8025',
    'not a url',
    'https://mail.example.com',
    'http://192.168.1.5:8025',
    'http://localhost.evil.example:8025',
    'http://localhost@evil.example',
    'http://user:secret@localhost:8025',
    'javascript:alert(1)',
    'file:///etc/passwd',
  ])('refuses %s', (value) => expect(localMailbox(value)).toBeUndefined());
});
