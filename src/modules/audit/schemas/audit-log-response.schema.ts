import { z } from 'zod';
import { AUDIT_STATUSES } from '../models';

export const auditLogEntrySchema = z.object({
  id          : z.string(),
  teamId      : z.string().nullable(),
  teamName    : z.string().nullable(),
  userId      : z.string(),
  userName    : z.string(),
  status      : z.enum(AUDIT_STATUSES),
  taskType    : z.string(),
  model       : z.string().nullable(),
  complexity  : z.number().int().nullable(),
  inputLength : z.number().int(),
  costCents   : z.number().int(),
  createdAt   : z.iso.datetime(),
  completedAt : z.iso.datetime().nullable(),
}).openapi('AuditLogEntry');

export const auditLogPageSchema = z.object({
  items      : z.array(auditLogEntrySchema),
  nextCursor : z.string().nullable(),
}).openapi('AuditLogPage');
