import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('joins conditional class names and drops falsy values', () => {
    expect(cn('px-2', false, undefined, null, 'py-1', { 'font-medium': true, hidden: false })).toBe('px-2 py-1 font-medium');
  });

  it('lets the later Tailwind class win on conflicts', () => {
    expect(cn('px-2 bg-primary', 'px-4', 'bg-surface-1')).toBe('px-4 bg-surface-1');
  });
});
