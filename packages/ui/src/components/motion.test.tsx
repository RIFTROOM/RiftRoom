import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActivePlate } from './shell/ActivePlate';
import { LikeHeart, PlayPause } from './shell/icons';

const menu = (current?: 'page') => (
  <div data-testid="list">
    <ActivePlate />
    <ul>
      <li>
        <a href="/chat" aria-current={current}>
          Чат
        </a>
      </li>
    </ul>
  </div>
);
const moves = (container: HTMLElement, name: string) => container.querySelector('svg')!.classList.contains(name);

describe('what moves on a change (DESIGN D-19)', () => {
  it('a heart beats when it is given: not when the page opens with it, nor when it is taken back', () => {
    const { container, rerender } = render(<LikeHeart liked />);
    expect(moves(container, 'motion-pop')).toBe(false);
    rerender(<LikeHeart liked={false} />);
    expect(moves(container, 'motion-pop')).toBe(false);
    rerender(<LikeHeart liked />);
    expect(moves(container, 'motion-pop')).toBe(true);
  });

  it('play and pause take the place of each other; the first one is just there', () => {
    const { container, rerender } = render(<PlayPause isPlaying={false} />);
    expect(moves(container, 'motion-swap')).toBe(false);
    const first = container.querySelector('svg');
    rerender(<PlayPause isPlaying />);
    expect(container.querySelector('svg')).not.toBe(first);
    expect(moves(container, 'motion-swap')).toBe(true);
  });

  it('the plate finds the open section through ancestors that are moving; without one it is not seen', () => {
    // An animated <li> is an offsetParent of its link, as in a browser: 10 px inside it, which is 80 px down the list.
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function top(this: HTMLElement) {
      return this.tagName === 'A' ? 10 : this.tagName === 'LI' ? 80 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function parent(this: HTMLElement) {
      return this.tagName === 'A' ? this.closest('li') : this.tagName === 'LI' ? screen.getByTestId('list') : null;
    });

    const { container, rerender } = render(menu());
    const plate = container.querySelector<HTMLElement>('[data-slot="active-plate"]')!;
    expect(plate.style.opacity).toBe('0');
    rerender(menu('page'));
    expect(plate.style.getPropertyValue('translate')).toBe('0px 90px');
    vi.restoreAllMocks();
  });
});
