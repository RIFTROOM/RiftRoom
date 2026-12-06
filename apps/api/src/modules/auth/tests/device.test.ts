import { describe, expect, it } from 'vitest';
import { DEVICE_BROWSERS, DEVICE_KINDS, DEVICE_OPERATING_SYSTEMS, describeDevice } from '../domain/device.js';

/* Synthetic, typical User-Agent strings. */
const UA = {
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadChrome: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
  androidPhoneOpera: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 OPR/86.0.0.0',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  chromebook: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

describe('describeDevice (AUTH-6)', () => {
  it.each([
    ['macSafari', { kind: 'desktop', os: 'macOS', browser: 'Safari' }],
    ['winChrome', { kind: 'desktop', os: 'Windows', browser: 'Chrome' }],
    ['winEdge', { kind: 'desktop', os: 'Windows', browser: 'Edge' }],
    ['linuxFirefox', { kind: 'desktop', os: 'Linux', browser: 'Firefox' }],
    ['iphoneSafari', { kind: 'mobile', os: 'iOS', browser: 'Safari' }],
    ['ipadChrome', { kind: 'tablet', os: 'iOS', browser: 'Chrome' }],
    ['androidPhoneOpera', { kind: 'mobile', os: 'Android', browser: 'Opera' }],
    ['androidTablet', { kind: 'tablet', os: 'Android', browser: 'Chrome' }],
    ['chromebook', { kind: 'desktop', os: 'ChromeOS', browser: 'Chrome' }],
  ] as const)('%s', (name, expected) => {
    expect(describeDevice(UA[name])).toEqual(expected);
  });

  it('no User-Agent is unknown; anything unrecognised is "other" — never an echo of the header', () => {
    expect(describeDevice(null)).toEqual({ kind: 'unknown', os: 'unknown', browser: 'unknown' });
    expect(describeDevice('   ')).toEqual({ kind: 'unknown', os: 'unknown', browser: 'unknown' });
    const hostile = '<script>alert(1)</script> anna@example.test 203.0.113.7 curl/8.0';
    const summary = describeDevice(hostile);
    expect(summary).toEqual({ kind: 'unknown', os: 'other', browser: 'other' });
    for (let length = 0; length < 600; length += 37) {
      const value = describeDevice('x'.repeat(length) + hostile);
      expect(DEVICE_KINDS).toContain(value.kind);
      expect(DEVICE_OPERATING_SYSTEMS).toContain(value.os);
      expect(DEVICE_BROWSERS).toContain(value.browser);
    }
  });
});
