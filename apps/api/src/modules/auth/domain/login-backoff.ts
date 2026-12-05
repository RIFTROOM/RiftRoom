/** Stage 6.4: cooldown after the first two failures, capped at one minute. */
export function loginCooldownSeconds(failedAttempts: number): number {
  if (!Number.isSafeInteger(failedAttempts) || failedAttempts < 3) return 0;
  return Math.min(60, 2 ** Math.min(6, failedAttempts - 3));
}
