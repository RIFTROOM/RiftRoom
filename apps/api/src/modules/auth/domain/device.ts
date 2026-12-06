/*
 * A short, safe description of the device behind a session, for the session list (AUTH-6). Plain TypeScript (L1, L2).
 *
 * Derived from the stored User-Agent on every read and made only of fixed values: the raw header never leaves the
 * server (it is free-form text a client chooses — it can carry anything, also markup or personal data), and nothing
 * that is not on these lists is ever echoed. No IP address, no location.
 */

export const DEVICE_KINDS = ['desktop', 'mobile', 'tablet', 'unknown'] as const;
export const DEVICE_OPERATING_SYSTEMS = ['Windows', 'macOS', 'iOS', 'Android', 'ChromeOS', 'Linux', 'other', 'unknown'] as const;
export const DEVICE_BROWSERS = ['Edge', 'Opera', 'Firefox', 'Chrome', 'Safari', 'other', 'unknown'] as const;

export type DeviceKind = (typeof DEVICE_KINDS)[number];
export type DeviceOperatingSystem = (typeof DEVICE_OPERATING_SYSTEMS)[number];
export type DeviceBrowser = (typeof DEVICE_BROWSERS)[number];

export interface DeviceSummary {
  readonly kind: DeviceKind;
  readonly os: DeviceOperatingSystem;
  readonly browser: DeviceBrowser;
}

const UNKNOWN: DeviceSummary = Object.freeze({ kind: 'unknown', os: 'unknown', browser: 'unknown' });

/** Tested in order: the first match wins (Edge and Opera also say "Chrome", Chrome also says "Safari"). */
const BROWSERS: readonly (readonly [RegExp, DeviceBrowser])[] = [
  [/\bEdg(?:e|A|iOS)?\//, 'Edge'],
  [/\b(?:OPR|Opera|OPiOS)\//, 'Opera'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS|Chromium)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
];

const SYSTEMS: readonly (readonly [RegExp, DeviceOperatingSystem])[] = [
  [/\bWindows (?:NT|Phone)\b/, 'Windows'],
  [/\b(?:iPhone|iPad|iPod)\b/, 'iOS'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\b(?:Macintosh|Mac OS X)\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

const DESKTOP_SYSTEMS: ReadonlySet<DeviceOperatingSystem> = new Set(['Windows', 'macOS', 'ChromeOS', 'Linux']);

/** The summary of a stored User-Agent (null: none was sent). Never throws; unrecognised parts are `other`. */
export function describeDevice(userAgent: string | null): DeviceSummary {
  if (userAgent === null || userAgent.trim() === '') return UNKNOWN;
  const os = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'other';
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1] ?? 'other';
  return { kind: kindOf(userAgent, os), os, browser };
}

function kindOf(userAgent: string, os: DeviceOperatingSystem): DeviceKind {
  if (/\b(?:iPad|Tablet)\b/.test(userAgent) || (os === 'Android' && !/\bMobile\b/.test(userAgent))) return 'tablet';
  if (/\b(?:Mobi|Mobile|iPhone|iPod)\b/.test(userAgent) || os === 'Android') return 'mobile';
  return DESKTOP_SYSTEMS.has(os) ? 'desktop' : 'unknown';
}
