import { describe, it, expect } from 'vitest';
import { decodeCursor, encodeCursor } from '../cursor';

describe('audit cursor', () => {
  it('should give back the position it was built from', () => {
    const cursor = { createdAt: new Date('2026-12-14T15:00:00.123Z'), id: 'cm1234567890auditabcdefg' };

    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    ['not base64', '%%%'],
    ['empty', ''],
    ['no id', Buffer.from('2026-12-14T15:00:00.000Z').toString('base64url')],
    ['not a date', Buffer.from('yesterday|abc').toString('base64url')],
    ['an extra part', Buffer.from('2026-12-14T15:00:00.000Z|abc|def').toString('base64url')],
  ])('should reject a cursor that is %s', (_name, value) => {
    expect(decodeCursor(value)).toBeNull();
  });
});
