import { inject, injectable } from 'tsyringe';
import { Forbidden } from '@shared/errors/app-error';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';
import { IAuditLogReader } from '../repositories/iaudit-log.repository';
import { AUDIT_LOG_REPOSITORY } from '../repositories/audit-log.tokens';
import { decodeCursor, encodeCursor } from '../cursor';
import { AuditLogPageDto, ListAuditLogsDto } from '../dtos';

@injectable()
export class ListAuditLogsUseCase {
  constructor(
    @inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLogRepository: IAuditLogReader,
  ) {}

  async execute(user: AuthenticatedUser, dto: ListAuditLogsDto): Promise<AuditLogPageDto> {
    if (user.role !== 'TENANT_ADMIN') {
      throw new Forbidden('Only a tenant administrator can read the audit trail', 'INSUFFICIENT_ROLE');
    }

    const cursor = dto.cursor ? decodeCursor(dto.cursor) : null;
    const rows = await this.auditLogRepository.findPage(
      user.tenantId,
      { teamId: dto.teamId, status: dto.status },
      cursor,
      dto.limit,
    );

    const hasNextPage = rows.length > dto.limit;
    const items = rows.slice(0, dto.limit);
    const last = items[items.length - 1];

    return {
      items: items.map((row) => ({
        ...row,
        createdAt   : row.createdAt.toISOString(),
        completedAt : row.completedAt?.toISOString() ?? null,
      })),
      nextCursor: hasNextPage && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
    };
  }
}
