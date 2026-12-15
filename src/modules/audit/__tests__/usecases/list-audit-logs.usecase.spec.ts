import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ListAuditLogsUseCase } from '../../usecases/list-audit-logs.usecase';
import { decodeCursor, encodeCursor } from '../../cursor';
import type { AuditLogEntry, IAuditLogReader } from '../../repositories/iaudit-log.repository';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';

const admin: AuthenticatedUser = { userId: 'admin-1', tenantId: 'tenant-1', role: 'TENANT_ADMIN', sessionId: 's-1' };
const member: AuthenticatedUser = { ...admin, userId: 'member-1', role: 'MEMBER' };

const entry = (index: number): AuditLogEntry => ({
  id          : `log-${index}`,
  teamId      : 'team-1',
  teamName    : 'Atendimento',
  userId      : 'member-1',
  userName    : 'Membro',
  status      : 'SUCCESS',
  taskType    : 'classify',
  model       : 'orbita-lite',
  complexity  : 1,
  inputLength : 10,
  costCents   : 3,
  createdAt   : new Date(Date.UTC(2026, 11, 14, 15, 0, 0, 1000 - index)),
  completedAt : new Date(Date.UTC(2026, 11, 14, 15, 0, 1)),
});

describe('ListAuditLogsUseCase', () => {
  let repository: IAuditLogReader;
  let sut: ListAuditLogsUseCase;

  beforeEach(() => {
    repository = { findPage: vi.fn().mockResolvedValue([entry(1), entry(2)]) };
    sut = new ListAuditLogsUseCase(repository);
  });

  it('should refuse a member with 403 INSUFFICIENT_ROLE, before reading anything', async () => {
    await expect(sut.execute(member, { limit: 50 })).rejects.toMatchObject({ statusCode: 403, code: 'INSUFFICIENT_ROLE' });
    expect(repository.findPage).not.toHaveBeenCalled();
  });

  it('should read the trail of the tenant of the session, with the filters and the page size', async () => {
    await sut.execute(admin, { limit: 2, teamId: 'team-1', status: 'SUCCESS' });

    expect(repository.findPage).toHaveBeenCalledWith('tenant-1', { teamId: 'team-1', status: 'SUCCESS' }, null, 2);
  });

  it('should answer the whole page and no cursor when there is no next page', async () => {
    const page = await sut.execute(admin, { limit: 2 });

    expect(page.items.map((item) => item.id)).toEqual(['log-1', 'log-2']);
    expect(page.items[0].createdAt).toBe('2026-12-14T15:00:00.999Z');
    expect(page.nextCursor).toBeNull();
  });

  it('should drop the extra row and point the cursor at the last row of the page', async () => {
    (repository.findPage as any).mockResolvedValue([entry(1), entry(2), entry(3)]);

    const page = await sut.execute(admin, { limit: 2 });

    expect(page.items).toHaveLength(2);
    expect(decodeCursor(page.nextCursor!)).toEqual({ createdAt: entry(2).createdAt, id: 'log-2' });
  });

  it('should continue from the cursor it is given', async () => {
    const cursor = encodeCursor({ createdAt: entry(2).createdAt, id: 'log-2' });

    await sut.execute(admin, { limit: 50, cursor });

    expect(repository.findPage).toHaveBeenCalledWith('tenant-1', {}, { createdAt: entry(2).createdAt, id: 'log-2' }, 50);
  });
});
