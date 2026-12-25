import React from 'react';
import { describe, expect, test } from 'vitest';
import { render } from '@testing-library/react';
import { MapTrack } from './MapTrack';

const KEY = 'Philadelphia-Pittsburgh';

/** The middle point of a drawn line, and its width. */
function line(el: Element): { x: number; y: number; width: number } {
  const numbers = (el.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const middle = Math.floor(numbers.length / 4) * 2;
  return { x: numbers[middle], y: numbers[middle + 1], width: Number(el.getAttribute('stroke-width')) };
}

describe('MapTrack', () => {
  test.each([1, 11 / 6])("another player's line shows beside the player's planned one at scale %f", (scale) => {
    const { container } = render(
      <svg>
        <MapTrack
          mine={{ id: '0', color: 'red', segments: [] }}
          others={[{ id: '1', color: 'blue', segments: [KEY] }]}
          planned={[KEY]}
          scale={scale}
        />
      </svg>
    );
    const theirs = line(container.querySelector('[data-owner="1"]')!);
    const casing = line(container.querySelector('.mapTrack__line--casing')!);
    const apart = Math.hypot(theirs.x - casing.x, theirs.y - casing.y);
    // How far their line reaches past the casing drawn over it: at least a third of its width.
    const showing = apart + theirs.width / 2 - casing.width / 2;
    expect(showing).toBeGreaterThan(theirs.width / 3);
  });
});
