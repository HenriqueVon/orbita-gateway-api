import request from 'supertest';
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../test/integration/database';
import { app } from '../../app';
import { seedDemo } from '../seed-demo';

const PASSWORD = 'a-synthetic-seed-password';

describe('seedDemo (PostgreSQL)', () => {
  beforeEach(async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await resetDatabase();
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('should create two tenants whose users sign in with the given password', async () => {
    const emails = await seedDemo(prisma, PASSWORD);

    expect(await prisma.tenant.count()).toBe(2);
    expect(emails).toHaveLength(4);

    const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email: emails[0], password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('should run again without duplicating anything, and replace the password', async () => {
    await seedDemo(prisma, PASSWORD);
    const counts = async () => Promise.all([prisma.tenant.count(), prisma.team.count(), prisma.user.count(), prisma.teamMember.count()]);
    const before = await counts();

    await seedDemo(prisma, 'another-synthetic-password');

    expect(await counts()).toEqual(before);
    const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email: 'admin.alfa@example.com', password: 'another-synthetic-password' });
    expect(res.status).toBe(200);
  });

  it('should refuse a short password before writing anything', async () => {
    await expect(seedDemo(prisma, 'short')).rejects.toThrow('at least 12 characters');
    expect(await prisma.tenant.count()).toBe(0);
  });
});
