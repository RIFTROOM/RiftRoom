import { useState } from 'react';

/** Whether the value has changed since the component appeared: what was there from the start does not animate. */
export function useChanged(value: unknown): boolean {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (!changed && !Object.is(first, value)) setChanged(true);
  return changed;
}
