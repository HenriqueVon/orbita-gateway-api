import request from 'supertest';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { app } from '../../../app';
import { PasswordHasherService } from '../../identity/services/password-hasher.service';

// Synthetic values only
const PASSWORD = 'a-synthetic-password-for-tests';

const list = (accessToken: string | null, query = '') => {
  const call = request(app).get(`/v1/api/audit-logs${query}`).set('x-api-key', env.apiKey);
  return accessToken ? call.set('authorization', `Bearer ${accessToken}`) : call;
};

async function login(email: string) {
  const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email, password: PASSWORD });
  return res.body.accessToken as string;
}

describe('Audit logs API (PostgreSQL)', () => {
  let ids: { tenantA: string, tenantB: string, teamA: string, teamB: string, userA: string, memberA: string };
  let adminA: string;
  let memberA: string;
  let adminB: string;

  const writeRows = async (tenantId: string, teamId: string, userId: string, count: number, status: 'SUCCESS' | 'BUDGET_EXCEEDED' = 'SUCCESS') => {
    const base = Date.now() - 1_000_000;
    await prisma.auditLog.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        tenantId, teamId, userId, status, taskType    : 'classify', model       : 'orbita-lite', complexity  : 1, inputLength : index, costCents   : status === 'SUCCESS' ? 3 : 0,
        createdAt   : new Date(base + index * 1000), completedAt : new Date(base + index * 1000 + 100),
      })),
    });
  };

  beforeAll(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  beforeEach(async () => {
    await resetDatabase();
    const passwordHash = await new PasswordHasherService().hash(PASSWORD);
    const tenantA = await prisma.tenant.create({ data: { name: 'Tenant A' } });
    const tenantB = await prisma.tenant.create({ data: { name: 'Tenant B' } });
    const adminAUser = await prisma.user.create({ data: { tenantId: tenantA.id, email: 'admin.a@example.com', name: 'Admin A', passwordHash, role: 'TENANT_ADMIN' } });
    const memberAUser = await prisma.user.create({ data: { tenantId: tenantA.id, email: 'member.a@example.com', name: 'Member A', passwordHash } });
    const adminBUser = await prisma.user.create({ data: { tenantId: tenantB.id, email: 'admin.b@example.com', name: 'Admin B', passwordHash, role: 'TENANT_ADMIN' } });
    const teamA = await prisma.team.create({ data: { tenantId: tenantA.id, name: 'Sales' } });
    const teamB = await prisma.team.create({ data: { tenantId: tenantB.id, name: 'Support' } });
    ids = { tenantA: tenantA.id, tenantB: tenantB.id, teamA: teamA.id, teamB: teamB.id, userA: adminAUser.id, memberA: memberAUser.id };
    await writeRows(tenantA.id, teamA.id, memberAUser.id, 5);
    await writeRows(tenantB.id, teamB.id, adminBUser.id, 3);
    adminA = await login('admin.a@example.com');
    memberA = await login('member.a@example.com');
    adminB = await login('admin.b@example.com');
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('should answer the trail of the tenant of the administrator, the newest first, with the names', async () => {
    const res = await list(adminA);

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(5);
    expect(res.body.items.map((item: any) => item.inputLength)).toEqual([4, 3, 2, 1, 0]);
    expect(res.body.items[0]).toEqual({
      id          : expect.any(String),
      teamId      : ids.teamA,
      teamName    : 'Sales',
      userId      : ids.memberA,
      userName    : 'Member A',
      status      : 'SUCCESS',
      taskType    : 'classify',
      model       : 'orbita-lite',
      complexity  : 1,
      inputLength : 4,
      costCents   : 3,
      createdAt   : expect.stringMatching(/Z$/),
      completedAt : expect.stringMatching(/Z$/),
    });
    expect(res.body.nextCursor).toBeNull();
  });

  it('should never show the trail of another tenant', async () => {
    const own = await list(adminB);

    expect(own.body.items).toHaveLength(3);
    expect(own.body.items.every((item: any) => item.teamId === ids.teamB)).toBe(true);
    // Asking for a team of another tenant is not an error and gives nothing
    const crossed = await list(adminB, `?teamId=${ids.teamA}`);
    expect(crossed.status).toBe(200);
    expect(crossed.body.items).toEqual([]);
  });

  it('should refuse a member with 403 INSUFFICIENT_ROLE', async () => {
    const res = await list(memberA);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'Only a tenant administrator can read the audit trail', code: 'INSUFFICIENT_ROLE' });
  });

  it('should require the API key and the access token', async () => {
    expect((await request(app).get('/v1/api/audit-logs').set('authorization', 'Bearer x')).status).toBe(401);
    expect((await list(null)).status).toBe(401);
    expect((await list('not-a-token')).status).toBe(401);
    expect((await request(app).get('/v1/api/audit-logs').set('x-api-key', 'wrong').set('authorization', `Bearer ${adminA}`)).status).toBe(403);
  });

  it('should page with a cursor, without repeating or skipping a row', async () => {
    const first = await list(adminA, '?limit=2');
    const second = await list(adminA, `?limit=2&cursor=${first.body.nextCursor}`);
    const third = await list(adminA, `?limit=2&cursor=${second.body.nextCursor}`);

    expect([first, second, third].map((res) => res.body.items.map((item: any) => item.inputLength))).toEqual([[4, 3], [2, 1], [0]]);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    expect(third.body.nextCursor).toBeNull();
  });

  it('should filter by team and by status', async () => {
    const second = await prisma.team.create({ data: { tenantId: ids.tenantA, name: 'Backend' } });
    await writeRows(ids.tenantA, second.id, ids.memberA, 2, 'BUDGET_EXCEEDED');

    const byTeam = await list(adminA, `?teamId=${second.id}`);
    const byStatus = await list(adminA, '?status=BUDGET_EXCEEDED');
    const both = await list(adminA, `?teamId=${ids.teamA}&status=BUDGET_EXCEEDED`);

    expect(byTeam.body.items).toHaveLength(2);
    expect(byStatus.body.items.map((item: any) => item.status)).toEqual(['BUDGET_EXCEEDED', 'BUDGET_EXCEEDED']);
    expect(both.body.items).toEqual([]);
  });

  it.each([
    ['a limit of zero', '?limit=0'],
    ['a limit above 200', '?limit=201'],
    ['a limit that is not a number', '?limit=many'],
    ['a cursor that is not one', '?cursor=abc'],
    ['an unknown status', '?status=DONE'],
    ['an unknown parameter, such as another tenant', '?tenantId=anything'],
  ])('should answer 400 for %s', async (_name, query) => {
    const res = await list(adminA, query);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Invalid query');
  });

  it('should show a request still in progress as PENDING', async () => {
    await prisma.auditLog.create({ data: { tenantId: ids.tenantA, teamId: ids.teamA, userId: ids.memberA, status: 'PENDING', taskType: 'draft', model: 'orbita-lite', complexity: 2, inputLength: 9, costCents: 3 } });

    const res = await list(adminA, '?status=PENDING');

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ status: 'PENDING', completedAt: null });
  });
});
