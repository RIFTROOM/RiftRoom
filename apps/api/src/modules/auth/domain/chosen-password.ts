/*
 * Whether a newly chosen password is too easy to guess (AUTH-1, SECURITY §2; NIST SP 800-63B §3.1.1.2: compare
 * with commonly used and compromised values, repetitive or sequential characters, and context-specific words).
 * Applied where a password is chosen — registration (Stage 6.3), later password change and reset — never at
 * sign-in. Local and deterministic: the password is not sent anywhere. Plain TypeScript (L1, L2).
 */
import { COMMON_BASE_WORDS, COMMON_PASSWORDS } from './common-passwords.js';
import type { Password } from './password.js';

/** Runs people type along a keyboard or an alphabet. A password made of one piece of these is refused. */
const RUNS: readonly string[] = [
  '1234567890',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  'qwertyuiopasdfghjklzxcvbnm',
  '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p',
  'qazwsxedcrfvtgbyhnujmikolp',
  'abcdefghijklmnopqrstuvwxyz',
  'йцукенгшщзхї',
  'фівапролджє',
  'ячсмитьбю',
  'йцукенгшщзхъ',
  'фывапролджэ',
  'абвгґдеєжзиіїйклмнопрстуфхцчшщьюя',
];
const RUN_SEARCH = [...RUNS, ...RUNS.map((run) => [...run].toReversed().join(''))];

const COMMON = new Set(COMMON_PASSWORDS);
const BASE_WORDS = new Set(COMMON_BASE_WORDS);

/** The comparison form: NFKC, lower case, letters and digits only (spaces and symbols are decoration). */
function comparable(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** True when the whole text is a slice of one keyboard or alphabet run, in either direction. */
function isRun(text: string): boolean {
  return text.length > 0 && RUN_SEARCH.some((run) => run.includes(text));
}

/** True when the text is one short unit (up to 4 characters, a run or a common word) repeated: `abcabcabcabc`. */
function isRepetition(text: string): boolean {
  const characters = [...text];
  for (let size = 1; size <= Math.floor(characters.length / 2); size += 1) {
    if (characters.length % size !== 0) continue;
    const unit = characters.slice(0, size).join('');
    if (unit.repeat(characters.length / size) === text && (size <= 4 || isRun(unit) || COMMON.has(unit) || BASE_WORDS.has(unit))) return true;
  }
  return false;
}

/**
 * Whether `password` must be refused as too common. `context` holds what the user typed next to it at sign-up —
 * the e-mail address, handle and display name: a password built from them is refused as well.
 */
export function isTooCommonPassword(password: Password, context: readonly string[] = []): boolean {
  const whole = comparable(password);
  // Fewer than 6 letters and digits: decoration around next to nothing.
  if ([...whole].length < 6) return true;
  if (COMMON.has(whole) || isRun(whole) || isRepetition(whole)) return true;

  const letters = whole.replace(/\p{N}/gu, '');
  const digits = whole.replace(/\p{L}/gu, '');
  // A common word, a run or no letters at all, decorated with a few digits or a digit run: `Password2026!`,
  // `qwerty1990`, `Admin!123456789`.
  if (letters === '' || BASE_WORDS.has(letters) || isRun(letters) || isRepetition(letters)) {
    if (digits === '' || isRun(digits) || isRepetition(digits) || [...digits].length <= 6) return true;
  }

  for (const value of context) {
    // Each part counts on its own: the whole value, the local part of an e-mail address and every dot-separated
    // piece of it (`ann.koval@example.test` → `annkoval`, `ann`, `koval`, `example`, `test`).
    const parts = new Set([value, value.split('@')[0] ?? '', ...value.split(/[@.]/u)].map(comparable));
    for (const part of parts) {
      if ([...part].length < 3) continue;
      const nearlyAll = whole.includes(part) && [...whole].length - [...part].length < 6;
      if (whole === part || letters === part || nearlyAll) return true;
    }
  }
  return false;
}

/** The chosen password is on the list of common passwords or follows a pattern of one. Carries nothing of it. */
export class PasswordTooCommonError extends Error {
  readonly code = 'AUTH_PASSWORD_TOO_COMMON';

  constructor() {
    super('The password is too common or too easy to guess');
    this.name = 'PasswordTooCommonError';
  }
}
