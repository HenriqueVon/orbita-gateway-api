import type { AuditStatus } from '@prisma/client';
import type { Transaction } from '@shared/database/transaction';

export type NewAuditLog = {
  tenantId    : string;
  // Null only for a request for a team the user is not in
  teamId      : string | null;
  userId      : string;
  status      : AuditStatus;
  taskType    : string;
  model       : string | null;
  complexity  : number | null;
  inputLength : number;
  costCents   : number;
};

export type AuditLogCompletion = {
  status    : AuditStatus;
  costCents : number;
};

export type AuditLogCursor = {
  createdAt : Date;
  id        : string;
};

export type AuditLogFilters = {
  teamId? : string;
  status? : AuditStatus;
};

export type AuditLogEntry = {
  id          : string;
  teamId      : string | null;
  teamName    : string | null;
  userId      : string;
  userName    : string;
  status      : AuditStatus;
  taskType    : string;
  model       : string | null;
  complexity  : number | null;
  inputLength : number;
  costCents   : number;
  createdAt   : Date;
  completedAt : Date | null;
};

// What the requests of the gateway use to write the trail
export interface IAuditLogWriter {
  // A PENDING row is completed later by complete; any other status is final and stamped as completed now
  create(entry: NewAuditLog, tx?: Transaction): Promise<string>;
  // Completes a PENDING row. It fails when the row is not PENDING: a request is completed once.
  complete(id: string, completion: AuditLogCompletion, tx?: Transaction): Promise<void>;
}

export interface IAuditLogReader {
  // The newest first, one tenant only. Returns one row more than the limit, so the caller knows there is a next page.
  findPage(tenantId: string, filters: AuditLogFilters, cursor: AuditLogCursor | null, limit: number): Promise<AuditLogEntry[]>;
}

export interface IAuditLogRepository extends IAuditLogWriter, IAuditLogReader {}
