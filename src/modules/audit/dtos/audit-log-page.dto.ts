import { z } from 'zod';
import { auditLogPageSchema } from '../schemas/audit-log-response.schema';

export type AuditLogPageDto = z.infer<typeof auditLogPageSchema>;
