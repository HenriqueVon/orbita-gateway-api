import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { prisma } from '@services/database/prisma/prisma.client';
import { PrismaTransactionRunner } from '@shared/database/prisma-transaction-runner';
import { TeamBudgetRepository } from '../../ai-request/repositories/team-budget.repository';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { AuditLogRepository } from '../repositories/audit-log.repository';
import type { NewAuditLog } from '../repositories/iaudit-log.repository';

const repository = new AuditLogRepository();
const budgets = new TeamBudgetRepository();
const transactions = new PrismaTransactionRunner();
const DECEMBER = new Date('2026-12-01T00:00:00Z');

let tenantId: string;
let otherTenantId: string;
let userId: string;
let otherUserId: string;
let teamId: string;
let otherTeamId: string;

const entry = (overrides: Partial<NewAuditLog> = {}): NewAuditLog => ({
  tenantId, teamId, userId, status: 'PENDING', taskType: 'classify', model: 'orbita-lite', complexity: 1, inputLength: 10, costCents: 3, ...overrides,
});

describe('AuditLogRepository (PostgreSQL)', () => {
  beforeEach(async () => {
    await resetDatabase();
    const tenant = await prisma.tenant.create({ data: { name: 'Tenant' } });
    const other = await prisma.tenant.create({ data: { name: 'Other' } });
    const user = await prisma.user.create({ data: { tenantId: tenant.id, email: 'a@example.com', name: 'A', passwordHash: 'x' } });
    const otherUser = await prisma.user.create({ data: { tenantId: other.id, email: 'b@example.com', name: 'B', passwordHash: 'x' } });
    const team = await prisma.team.create({ data: { tenantId: tenant.id, name: 'Team' } });
    const otherTeam = await prisma.team.create({ data: { tenantId: other.id, name: 'Other team' } });
    await prisma.teamBudget.create({ data: { tenantId: tenant.id, teamId: team.id, monthlyLimitCents: 100 } });
    ({ id: tenantId } = tenant); ({ id: otherTenantId } = other); ({ id: userId } = user); ({ id: otherUserId } = otherUser);
    ({ id: teamId } = team); ({ id: otherTeamId } = otherTeam);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('create and complete', () => {
    it('should write a PENDING row without a completion instant, and a final row already completed', async () => {
      const pending = await prisma.auditLog.findUniqueOrThrow({ where: { id: await repository.create(entry()) } });
      const final = await prisma.auditLog.findUniqueOrThrow({ where: { id: await repository.create(entry({ status: 'BUDGET_EXCEEDED', costCents: 0 })) } });

      expect(pending.completedAt).toBeNull();
      expect(final.completedAt).toBeInstanceOf(Date);
    });

    it('should complete a PENDING row once, with the status and the cost charged', async () => {
      const id = await repository.create(entry());

      await repository.complete(id, { status: 'SUCCESS', costCents: 3 });

      expect(await prisma.auditLog.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SUCCESS', costCents: 3 });
      await expect(repository.complete(id, { status: 'MODEL_ERROR', costCents: 0 })).rejects.toThrow('not a PENDING request');
      expect((await prisma.auditLog.findUniqueOrThrow({ where: { id } })).status).toBe('SUCCESS');
    });

    it('should refuse to complete a row that does not exist', async () => {
      await expect(repository.complete('missing', { status: 'SUCCESS', costCents: 3 })).rejects.toThrow('not a PENDING request');
    });
  });

  describe('integrity in the database', () => {
    it('should refuse to delete a row', async () => {
      const id = await repository.create(entry());

      await expect(prisma.auditLog.delete({ where: { id } })).rejects.toThrow(/append-only/);
      expect(await prisma.auditLog.count()).toBe(1);
    });

    it('should refuse to change a row that is not PENDING', async () => {
      const id = await repository.create(entry({ status: 'SUCCESS' }));

      await expect(prisma.auditLog.update({ where: { id }, data: { costCents: 0 } })).rejects.toThrow(/only a PENDING row can be completed/);
    });

    it('should refuse to change anything of a PENDING row but its status, cost and completion instant', async () => {
      const id = await repository.create(entry());

      await expect(prisma.auditLog.update({ where: { id }, data: { model: 'orbita-pro' } })).rejects.toThrow(/only the status, the cost and the completion instant can change/);
      await expect(prisma.auditLog.update({ where: { id }, data: { createdAt: new Date('2020-01-01') } })).rejects.toThrow(/append-only/);
      await expect(prisma.auditLog.update({ where: { id }, data: { userId: otherUserId, tenantId: otherTenantId } })).rejects.toThrow();
    });

    it('should refuse a team or a user of another tenant', async () => {
      await expect(repository.create(entry({ teamId: otherTeamId }))).rejects.toThrow();
      await expect(repository.create(entry({ userId: otherUserId }))).rejects.toThrow();
    });

    it('should refuse to delete a team or a user that has a trail, and keep the trail', async () => {
      await repository.create(entry());

      await expect(prisma.team.delete({ where: { id: teamId } })).rejects.toThrow();
      await expect(prisma.user.delete({ where: { id: userId } })).rejects.toThrow();
      expect(await prisma.auditLog.count()).toBe(1);
    });

    it.each([
      ['a PENDING row with a completion instant', { status: 'PENDING' as const, completedAt: new Date() }],
      ['a final row without a completion instant', { status: 'SUCCESS' as const, completedAt: null }],
      ['a team access denial with a team', { status: 'TEAM_ACCESS_DENIED' as const, completedAt: new Date() }],
      ['a negative cost', { status: 'SUCCESS' as const, completedAt: new Date(), costCents: -1 }],
      ['a negative input size', { status: 'SUCCESS' as const, completedAt: new Date(), inputLength: -1 }],
    ])('should refuse %s', async (_name, data) => {
      await expect(prisma.auditLog.create({ data: { tenantId, teamId, userId, taskType: 'classify', inputLength: 1, ...data } })).rejects.toThrow();
    });

    it('should refuse a request without a team unless it is a team access denial', async () => {
      await expect(prisma.auditLog.create({ data: { tenantId, teamId: null, userId, status: 'SUCCESS', taskType: 'classify', inputLength: 1, completedAt: new Date() } })).rejects.toThrow();
      await expect(repository.create(entry({ teamId: null, status: 'TEAM_ACCESS_DENIED', model: null, complexity: null, costCents: 0 }))).resolves.toBeTypeOf('string');
    });
  });

  describe('transaction with the budget reservation', () => {
    it('should keep the reservation and the PENDING row together', async () => {
      const { reservation, id } = await transactions.run(async (tx) => ({
        reservation : await budgets.reserve(teamId, DECEMBER, 30, tx),
        id          : await repository.create(entry({ costCents: 30 }), tx),
      }));

      expect(reservation).toEqual({ limitCents: 100, usedCents: 30 });
      expect((await prisma.teamBudgetUsage.findFirstOrThrow({ where: { teamId } })).usedCents).toBe(30);
      expect((await prisma.auditLog.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    });

    it('should roll back the reservation when the row cannot be written', async () => {
      await expect(transactions.run(async (tx) => {
        await budgets.reserve(teamId, DECEMBER, 30, tx);
        await repository.create(entry({ teamId: otherTeamId }), tx);
      })).rejects.toThrow();

      expect(await prisma.teamBudgetUsage.count()).toBe(0);
      expect(await prisma.auditLog.count()).toBe(0);
    });

    it('should give the budget back and complete the row together', async () => {
      const id = await transactions.run(async (tx) => {
        await budgets.reserve(teamId, DECEMBER, 30, tx);
        return repository.create(entry({ costCents: 30 }), tx);
      });

      await transactions.run(async (tx) => {
        await budgets.release(teamId, DECEMBER, 30, tx);
        await repository.complete(id, { status: 'MODEL_TIMEOUT', costCents: 0 }, tx);
      });

      expect((await prisma.teamBudgetUsage.findFirstOrThrow({ where: { teamId } })).usedCents).toBe(0);
      expect(await prisma.auditLog.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'MODEL_TIMEOUT', costCents: 0 });
    });

    it('should not give the budget back when the row cannot be completed', async () => {
      const id = await transactions.run(async (tx) => {
        await budgets.reserve(teamId, DECEMBER, 30, tx);
        return repository.create(entry({ costCents: 30 }), tx);
      });
      await repository.complete(id, { status: 'SUCCESS', costCents: 30 });

      await expect(transactions.run(async (tx) => {
        await budgets.release(teamId, DECEMBER, 30, tx);
        await repository.complete(id, { status: 'MODEL_TIMEOUT', costCents: 0 }, tx);
      })).rejects.toThrow();

      expect((await prisma.teamBudgetUsage.findFirstOrThrow({ where: { teamId } })).usedCents).toBe(30);
    });
  });

  describe('findPage', () => {
    it('should read one tenant only, the newest first, with the names of the team and the user', async () => {
      await repository.create(entry({ inputLength: 1 }));
      await repository.create(entry({ inputLength: 2 }));
      await prisma.auditLog.create({ data: { tenantId: otherTenantId, userId: otherUserId, teamId: null, status: 'TEAM_ACCESS_DENIED', taskType: 'classify', inputLength: 9, completedAt: new Date() } });

      const rows = await repository.findPage(tenantId, {}, null, 10);

      expect(rows.map((row) => row.inputLength)).toEqual([2, 1]);
      expect(rows[0]).toMatchObject({ teamName: 'Team', userName: 'A' });
      expect(rows[0]).not.toHaveProperty('tenantId');
    });

    it('should walk the whole trail page by page without repeating or skipping a row, even with rows at the same instant', async () => {
      const sameInstant = new Date('2026-12-14T15:00:00.000Z');
      await prisma.auditLog.createMany({
        data: Array.from({ length: 7 }, (_, index) => ({
          tenantId, teamId, userId, status      : 'SUCCESS' as const, taskType    : 'classify', inputLength : index, completedAt : sameInstant,
          createdAt   : index < 4 ? sameInstant : new Date(sameInstant.getTime() + index * 1000),
        })),
      });

      const seen: number[] = [];
      let cursor: { createdAt: Date, id: string } | null = null;
      for (let page = 0; page < 10; page++) {
        const rows = await repository.findPage(tenantId, {}, cursor, 3);
        seen.push(...rows.slice(0, 3).map((row) => row.inputLength));
        if (rows.length <= 3) break;
        cursor = { createdAt: rows[2].createdAt, id: rows[2].id };
      }

      expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(new Set(seen).size).toBe(7);
    });

    it('should filter by team and by status', async () => {
      const second = await prisma.team.create({ data: { tenantId, name: 'Second' } });
      await repository.create(entry());
      await repository.create(entry({ teamId: second.id, status: 'BUDGET_EXCEEDED', costCents: 0 }));

      expect(await repository.findPage(tenantId, { teamId: second.id }, null, 10)).toHaveLength(1);
      expect((await repository.findPage(tenantId, { status: 'PENDING' }, null, 10))[0].teamId).toBe(teamId);
      expect(await repository.findPage(tenantId, { teamId: otherTeamId }, null, 10)).toEqual([]);
    });
  });
});
