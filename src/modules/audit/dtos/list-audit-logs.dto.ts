import { z } from 'zod';
import { listAuditLogsQuerySchema } from '../schemas/list-audit-logs.schema';

export type ListAuditLogsDto = z.infer<typeof listAuditLogsQuerySchema>;
