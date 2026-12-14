import { describe, it, expect } from 'vitest';
import { monthStartUtc, secondsUntilNextMonthUtc } from '../budget-period';

describe('budget period', () => {
  it.each([
    ['2026-12-14T15:00:00Z', '2026-12-01T00:00:00.000Z'],
    ['2026-12-31T23:59:59Z', '2026-12-01T00:00:00.000Z'],
    ['2027-01-01T00:00:00Z', '2027-01-01T00:00:00.000Z'],
    // Late on the last day in a western time zone is already the next month in UTC
    ['2026-12-31T22:00:00-03:00', '2027-01-01T00:00:00.000Z'],
  ])('should start the month of %s at %s', (now, start) => {
    expect(monthStartUtc(new Date(now)).toISOString()).toBe(start);
  });

  it('should count the seconds until the next UTC month, at least one', () => {
    expect(secondsUntilNextMonthUtc(new Date('2026-12-31T23:59:00Z'))).toBe(60);
    expect(secondsUntilNextMonthUtc(new Date('2026-12-31T23:59:59.900Z'))).toBe(1);
  });
});
