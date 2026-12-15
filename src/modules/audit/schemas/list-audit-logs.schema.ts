import { z } from 'zod';
import { AUDIT_STATUSES, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../models';
import { decodeCursor } from '../cursor';

export const listAuditLogsQuerySchema = z.object({
  limit  : z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  // The nextCursor of the previous page
  cursor : z.string().max(200).refine((value) => decodeCursor(value) !== null, 'Invalid cursor').optional(),
  teamId : z.string().min(1).max(64).optional(),
  status : z.enum(AUDIT_STATUSES).optional(),
}).strict();
