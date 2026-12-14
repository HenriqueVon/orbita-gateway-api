import request from 'supertest';
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { app } from '../../../app';
import { PasswordHasherService } from '../../identity/services/password-hasher.service';

// Synthetic values only
const PASSWORD = 'a-synthetic-password-for-tests';

const send = (accessToken: string | null, body: object) => {
  const call = request(app).post('/v1/api/ai/requests').set('x-api-key', env.apiKey);
  return (accessToken ? call.set('authorization', `Bearer ${accessToken}`) : call).send(body);
};

async function login(email: string) {
  const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email, password: PASSWORD });
  return res.body.accessToken as string;
}

describe('AI requests API (PostgreSQL)', () => {
  let ids: { teamA: string, teamA2: string, teamB: string };
  let ana: string;
  let bruno: string;

  beforeAll(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
  });

  beforeEach(async () => {
    await resetDatabase();
    const passwordHash = await new PasswordHasherService().hash(PASSWORD);
    const tenantA = await prisma.tenant.create({ data: { name: 'Tenant A' } });
    const tenantB = await prisma.tenant.create({ data: { name: 'Tenant B' } });
    const anaUser = await prisma.user.create({ data: { tenantId: tenantA.id, email: 'ana@example.com', name: 'Ana', passwordHash } });
    const brunoUser = await prisma.user.create({ data: { tenantId: tenantB.id, email: 'bruno@example.com', name: 'Bruno', passwordHash } });
    const teamA = await prisma.team.create({ data: { tenantId: tenantA.id, name: 'Sales' } });
    const teamA2 = await prisma.team.create({ data: { tenantId: tenantA.id, name: 'Backend' } });
    const teamB = await prisma.team.create({ data: { tenantId: tenantB.id, name: 'Support' } });
    await prisma.teamMember.create({ data: { tenantId: tenantA.id, teamId: teamA.id, userId: anaUser.id } });
    await prisma.teamMember.create({ data: { tenantId: tenantB.id, teamId: teamB.id, userId: brunoUser.id } });
    ids = { teamA: teamA.id, teamA2: teamA2.id, teamB: teamB.id };
    ana = await login('ana@example.com');
    bruno = await login('bruno@example.com');
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('should send a simple request to the economic model and a demanding one to the advanced model', async () => {
    const simple = await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'Replace with a short text.' });
    const demanding = await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: 'a'.repeat(2500) });

    expect(simple.status).toBe(200);
    expect(simple.body).toMatchObject({ model: 'orbita-lite', complexity: 1, costCents: 3 });
    expect(demanding.status).toBe(200);
    expect(demanding.body).toMatchObject({ model: 'orbita-pro', complexity: 5, costCents: 25 });
    expect(demanding.body.reason).toBe('complexity 5 >= 3: advanced model');
  });

  it('should answer the same for the same request', async () => {
    const body = { teamId: ids.teamA, taskType: 'draft', input: 'Replace with a text.' };

    expect((await send(ana, body)).body).toEqual((await send(ana, body)).body);
  });

  it('should answer 404 for a team of another tenant, for a team of the tenant the user is not in and for an unknown team', async () => {
    for (const teamId of [ids.teamB, ids.teamA2, 'unknown-team']) {
      const res = await send(ana, { teamId, taskType: 'classify', input: 'x' });

      expect(res.status, teamId).toBe(404);
      expect(res.body).toEqual({ message: 'Team not found', code: 'NOT_FOUND' });
    }

    expect((await send(bruno, { teamId: ids.teamA, taskType: 'classify', input: 'x' })).status).toBe(404);
  });

  it('should require the access token', async () => {
    const res = await send(null, { teamId: ids.teamA, taskType: 'classify', input: 'x' });

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('AUTH_TOKEN_INVALID');
  });

  it.each([
    ['an unknown task type', { teamId: 't', taskType: 'translate', input: 'x' }, ['taskType']],
    ['an empty input', { teamId: 't', taskType: 'classify', input: '' }, ['input']],
    ['an input over the limit', { teamId: 't', taskType: 'classify', input: 'a'.repeat(20001) }, ['input']],
    ['a field that does not exist', { teamId: 't', taskType: 'classify', input: 'x', model: 'orbita-pro' }, ['']],
  ])('should answer 400 for %s', async (_label, body, paths) => {
    const res = await send(ana, body);

    expect(res.status).toBe(400);
    expect(res.body.issues.map((issue: { path: string }) => issue.path)).toEqual(paths);
  });
});
