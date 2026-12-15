import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../test/integration/database';
import { app } from '../app';
import { seedDemo } from '../scripts/seed-demo';

// The gate of the first stage: the whole path of the gateway against PostgreSQL, with the two demo tenants
// the seed creates. Login, requests routed to both models, the warning and the block of the budget, the
// audit trail, and the access across tenants refused. Synthetic values only.
const PASSWORD = 'a-synthetic-password-for-tests';
const SECRET_PROMPT = 'a-synthetic-prompt-that-must-not-be-stored';

const asUser = (accessToken: string) => ({
  ask   : (body: object) => request(app).post('/v1/api/ai/requests').set('x-api-key', env.apiKey).set('authorization', `Bearer ${accessToken}`).send(body),
  audit : (query = '') => request(app).get(`/v1/api/audit-logs${query}`).set('x-api-key', env.apiKey).set('authorization', `Bearer ${accessToken}`),
});

async function login(email: string) {
  const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return asUser(res.body.accessToken);
}

describe('G1: the gateway end to end (PostgreSQL)', () => {
  let teams: Record<string, string>;

  beforeAll(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await resetDatabase();
    await seedDemo(prisma, PASSWORD);
    const all = await prisma.team.findMany({ include: { tenant: true } });
    teams = Object.fromEntries(all.map((team) => [`${team.tenant.name} / ${team.name}`, team.id]));
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('should run the whole path and prove the isolation between the two tenants', async () => {
    const adminAlfa = await login('admin.alfa@example.com');
    const memberAlfa = await login('membro.alfa@example.com');
    const adminBeta = await login('admin.beta@example.com');
    const engineering = teams['Alfa Varejo / Engenharia'];
    const support = teams['Alfa Varejo / Atendimento'];
    const betaEngineering = teams['Beta Seguros / Engenharia'];
    const betaLegal = teams['Beta Seguros / Jurídico'];

    // 1. The router uses both models, and says why
    const simple = await memberAlfa.ask({ teamId: support, taskType: 'classify', input: SECRET_PROMPT });
    const demanding = await memberAlfa.ask({ teamId: support, taskType: 'review-code', input: 'x'.repeat(2500) });
    expect(simple.body).toMatchObject({ model: 'orbita-lite', reason: 'complexidade 1 < 3: modelo econômico' });
    expect(demanding.body).toMatchObject({ model: 'orbita-pro', reason: expect.stringContaining('>= 3: modelo avançado') });

    // 2. The small budget (60 cents): no warning, then the warning, then the block, and a cheaper request still fits
    const spend = [];
    for (const taskType of ['review-code', 'review-code', 'review-code', 'classify', 'review-code', 'classify']) {
      spend.push(await adminAlfa.ask({ teamId: engineering, taskType, input: taskType === 'review-code' ? 'x'.repeat(1000) : 'x' }));
    }
    expect(spend.map((res) => res.status)).toEqual([200, 200, 200, 200, 429, 200]);
    expect(spend.map((res) => res.body.budget?.warning)).toEqual([false, false, false, true, undefined, true]);
    expect(spend[4].body.code).toBe('BUDGET_EXCEEDED');
    expect(Number(spend[4].headers['retry-after'])).toBeGreaterThan(0);

    // 3. A team without a budget is refused
    const noBudget = await adminBeta.ask({ teamId: betaLegal, taskType: 'classify', input: 'x' });
    expect(noBudget.status).toBe(403);
    expect(noBudget.body.code).toBe('BUDGET_NOT_CONFIGURED');

    // 4. A user of Alfa reaching for a team of Beta gets the same answer as for a team that does not exist, and charges nothing
    const crossed = await memberAlfa.ask({ teamId: betaEngineering, taskType: 'classify', input: 'x' });
    const unknown = await memberAlfa.ask({ teamId: 'a-team-that-does-not-exist', taskType: 'classify', input: 'x' });
    expect(crossed.status).toBe(404);
    expect(crossed.body).toEqual(unknown.body);
    expect(await prisma.teamBudgetUsage.count({ where: { teamId: betaEngineering } })).toBe(0);

    // 5. The trail of Alfa has every request of Alfa, refused ones included, and the budget adds up with it
    const trail = await adminAlfa.audit('?limit=200');
    expect(trail.status).toBe(200);
    const items = trail.body.items as any[];
    expect(items).toHaveLength(2 + 6 + 2);
    expect(items.every((item) => ['Atendimento', 'Engenharia', null].includes(item.teamName))).toBe(true);
    expect(items.filter((item) => item.status === 'BUDGET_EXCEEDED')).toHaveLength(1);
    expect(items.filter((item) => item.status === 'TEAM_ACCESS_DENIED').map((item) => item.teamId)).toEqual([null, null]);
    expect(items.some((item) => item.status === 'PENDING')).toBe(false);
    const charged = (name: string) => items.filter((item) => item.teamName === name).reduce((sum, item) => sum + item.costCents, 0);
    expect(charged('Engenharia')).toBe(51);
    expect((await prisma.teamBudgetUsage.findFirstOrThrow({ where: { teamId: engineering } })).usedCents).toBe(51);
    expect(charged('Atendimento')).toBe(
      (await prisma.teamBudgetUsage.findFirstOrThrow({ where: { teamId: support } })).usedCents,
    );

    // 6. Only the administrator reads it; the prompt is nowhere
    expect((await memberAlfa.audit()).status).toBe(403);
    expect(JSON.stringify(trail.body)).not.toContain(SECRET_PROMPT);
    expect(JSON.stringify(await prisma.auditLog.findMany())).not.toContain(SECRET_PROMPT);

    // 7. The administrator of Beta sees only Beta: its own refusal, nothing of Alfa, and not even by asking for the team of Alfa
    const betaTrail = await adminBeta.audit('?limit=200');
    expect(betaTrail.body.items.map((item: any) => item.status)).toEqual(['BUDGET_NOT_CONFIGURED']);
    expect((await adminBeta.audit(`?teamId=${engineering}`)).body.items).toEqual([]);
    expect(JSON.stringify(betaTrail.body)).not.toMatch(/Alfa|Atendimento|membro\.alfa/);
  });
});
