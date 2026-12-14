import { injectable } from 'tsyringe';
import { prisma } from '@services/database/prisma/prisma.client';
import { asClient, type Transaction } from '@shared/database/transaction';
import {
  AuditLogCompletion, AuditLogCursor, AuditLogEntry, AuditLogFilters, IAuditLogRepository, NewAuditLog,
} from './iaudit-log.repository';

@injectable()
export class AuditLogRepository implements IAuditLogRepository {
  async create(entry: NewAuditLog, tx?: Transaction): Promise<string> {
    const created = await asClient(tx).auditLog.create({
      data   : { ...entry, completedAt: entry.status === 'PENDING' ? null : new Date() },
      select : { id: true },
    });

    return created.id;
  }

  async complete(id: string, completion: AuditLogCompletion, tx?: Transaction): Promise<void> {
    // The status in the where makes this the one allowed change of a row, whatever the caller does
    const { count } = await asClient(tx).auditLog.updateMany({
      where : { id, status: 'PENDING' },
      data  : { status: completion.status, costCents: completion.costCents, completedAt: new Date() },
    });

    if (count !== 1) {
      throw new Error(`Audit log ${id} is not a PENDING request`);
    }
  }

  async findPage(tenantId: string, filters: AuditLogFilters, cursor: AuditLogCursor | null, limit: number): Promise<AuditLogEntry[]> {
    const rows = await prisma.auditLog.findMany({
      where: {
        // The tenant always comes from the session, never from the request
        tenantId,
        ...(filters.teamId && { teamId: filters.teamId }),
        ...(filters.status && { status: filters.status }),
        ...(cursor && {
          OR: [
            { createdAt: { lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, id: { lt: cursor.id } },
          ],
        }),
      },
      orderBy : [{ createdAt: 'desc' }, { id: 'desc' }],
      take    : limit + 1,
      include : { team: { select: { name: true } }, user: { select: { name: true } } },
    });

    return rows.map(({ team, user, tenantId: _tenantId, ...row }) => ({
      ...row,
      teamName : team?.name ?? null,
      userName : user.name,
    }));
  }
}
