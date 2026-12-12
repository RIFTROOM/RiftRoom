// ALLOWED: the definition is not a call; nor is a method of another object.
export function createRealtimeClient(options: unknown) {
  return options;
}
export const other = { createRealtimeClient: (x: unknown) => x };
other.createRealtimeClient(1);
