import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RiftMotionConfig } from './RiftMotionConfig';

describe('RiftMotionConfig', () => {
  it('renders its children', () => {
    render(
      <RiftMotionConfig>
        <p>Workspace</p>
      </RiftMotionConfig>,
    );
    expect(screen.getByText('Workspace')).toBeTruthy();
  });
});
