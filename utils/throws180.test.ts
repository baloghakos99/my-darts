import { describe, expect, it } from 'vitest';
import { appendThrows180, count180s, isoFromHitTimestamp, padThrows180ToCount } from './throws180';

describe('throws180', () => {
  it('counts legacy counter when the array is missing', () => {
    expect(count180s({ counter180: 3 })).toBe(3);
  });

  it('uses the array length when it is ahead of the legacy counter', () => {
    expect(count180s({ counter180: 1, throws180: ['a', 'b'] })).toBe(2);
  });

  it('appends timestamps', () => {
    expect(appendThrows180(['a'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('falls back when hit timestamp is missing', () => {
    expect(isoFromHitTimestamp(undefined, '2026-01-01T00:00:00.000Z')).toBe(
      '2026-01-01T00:00:00.000Z'
    );
  });

  it('pads missing historical 180s with the fill timestamp', () => {
    expect(padThrows180ToCount(['kept'], 3, 'now')).toEqual(['kept', 'now', 'now']);
    expect(padThrows180ToCount(['a', 'b'], 2, 'now')).toEqual(['a', 'b']);
  });
});
