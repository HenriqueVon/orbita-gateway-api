import type { AuditLogCursor } from './repositories/iaudit-log.repository';

// The cursor of a page is the position of its last row: the instant and the id, so the next page starts
// right after it even when rows share an instant. It is opaque to the caller.

export function encodeCursor(cursor: AuditLogCursor): string {
  return Buffer.from(`${cursor.createdAt.toISOString()}|${cursor.id}`).toString('base64url');
}

export function decodeCursor(value: string): AuditLogCursor | null {
  const [instant, id, ...rest] = Buffer.from(value, 'base64url').toString('utf8').split('|');
  const createdAt = new Date(instant ?? '');

  if (rest.length > 0 || !id || Number.isNaN(createdAt.getTime())) {
    return null;
  }

  return { createdAt, id };
}
