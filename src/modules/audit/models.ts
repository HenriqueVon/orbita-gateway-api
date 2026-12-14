import { AuditStatus } from '@prisma/client';

export { AuditStatus };

// The statuses a caller can filter by: every one the trail can hold
export const AUDIT_STATUSES = Object.values(AuditStatus) as [AuditStatus, ...AuditStatus[]];

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;
