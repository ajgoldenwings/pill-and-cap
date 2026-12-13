import { describe, expect, it } from 'vitest';
import { latestReviewed } from './sources';

describe('latestReviewed', () => {
  it('returns the most recent valid date', () => {
    expect(latestReviewed(['2024-01-05', '2025-03-01', 'bad', '', undefined])).toBe('2025-03-01');
  });
  it('returns null when there are no valid dates', () => {
    expect(latestReviewed([])).toBeNull();
    expect(latestReviewed(['', 'n/a'])).toBeNull();
  });
});
