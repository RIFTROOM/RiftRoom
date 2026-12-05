import { describe, expect, it } from 'vitest';
import { loginCooldownSeconds } from '../domain/login-backoff.js';

describe('login failure cooldown', () => {
  it('leaves the first two failures without a cooldown', () => {
    expect([0, 1, 2].map(loginCooldownSeconds)).toEqual([0, 0, 0]);
  });

  it('increases the cooldown and caps it at one minute', () => {
    expect([3, 4, 5, 6, 7, 8, 9, 100].map(loginCooldownSeconds)).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
  });
});
