import request from 'supertest';
import { container } from 'tsyringe';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { env } from '@config/env';
import { prisma } from '@services/database/prisma/prisma.client';
import { closeDatabase, resetDatabase } from '../../../test/integration/database';
import { app } from '../../../app';
import { PasswordHasherService } from '../../identity/services/password-hasher.service';
import { ModelAdapterService, type CompletionRequest, type ModelAdapter } from '../services/model-adapter.service';

// Synthetic values only
const PASSWORD = 'a-synthetic-password-for-tests';

// A code review of 1,000 characters is the smallest one the advanced model takes: complexity 2 + 1, 15 cents
const LONG_CODE = 'x'.repeat(1000);

const send = (accessToken: string | null, body: object) => {
  const call = request(app).post('/v1/api/ai/requests').set('x-api-key', env.apiKey);
  return (accessToken ? call.set('authorization', `Bearer ${accessToken}`) : call).send(body);
};

async function login(email: string) {
  const res = await request(app).post('/v1/api/auth/login').set('x-api-key', env.apiKey).send({ email, password: PASSWORD });
  return res.body.accessToken as string;
}

describe('AI requests API (PostgreSQL)', () => {
  let ids: { tenantA: string, teamA: string, teamA2: string, teamB: string };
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
    await prisma.teamBudget.create({ data: { tenantId: tenantA.id, teamId: teamA.id, monthlyLimitCents: 1000 } });
    await prisma.teamBudget.create({ data: { tenantId: tenantB.id, teamId: teamB.id, monthlyLimitCents: 1000 } });
    ids = { tenantA: tenantA.id, teamA: teamA.id, teamA2: teamA2.id, teamB: teamB.id };
    ana = await login('ana@example.com');
    bruno = await login('bruno@example.com');
  });

  afterEach(() => {
    // Undo a replaced model adapter
    container.register(ModelAdapterService, { useClass: ModelAdapterService });
  });

  afterAll(async () => {
    await closeDatabase();
  });

  const usedCents = async (teamId: string) =>
    (await prisma.teamBudgetUsage.findFirst({ where: { teamId } }))?.usedCents ?? 0;

  const setLimit = (teamId: string, monthlyLimitCents: number) =>
    prisma.teamBudget.update({ where: { teamId }, data: { monthlyLimitCents } });

  describe('masking of CPFs and e-mails', () => {
    it('should hand the model the input with the CPF and the e-mail masked, answer the counts and store neither value', async () => {
      // Synthetic values only
      const input = 'Cliente pessoa.exemplo@example.com, CPF 000.000.000-00, pediu a segunda via do boleto.';
      const received: CompletionRequest[] = [];
      const real = new ModelAdapterService();
      const recording = {
        get: (model: ModelAdapter['model']): ModelAdapter => {
          const adapter = real.get(model);
          return {
            model             : adapter.model,
            estimateCostCents : (inputLength) => adapter.estimateCostCents(inputLength),
            complete          : (completion) => {
              received.push(completion);
              return adapter.complete(completion);
            },
          };
        },
      };
      container.register(ModelAdapterService, { useValue: recording as unknown as ModelAdapterService });

      const res = await send(ana, { teamId: ids.teamA, taskType: 'summarize', input });

      expect(res.status).toBe(200);
      expect(res.body.masked).toEqual({ cpf: 1, email: 1 });
      expect(received).toEqual([{ taskType: 'summarize', input: 'Cliente [EMAIL], CPF [CPF], pediu a segunda via do boleto.' }]);
      const row = await prisma.auditLog.findFirstOrThrow({ where: { teamId: ids.teamA } });
      expect(row).toMatchObject({ status: 'SUCCESS', inputLength: input.length });
      for (const value of ['000.000.000-00', 'pessoa.exemplo@example.com']) {
        expect(JSON.stringify(received)).not.toContain(value);
        expect(JSON.stringify(res.body)).not.toContain(value);
        expect(JSON.stringify(row)).not.toContain(value);
      }
    });
  });

  it('should return real simulated results using only masked text and charge both calls once', async () => {
    const input = 'Cliente teste@example.com confirmou a visita às 15h. O gestor anotou. A equipe recebeu o aviso.';
    const summary = await send(ana, { teamId: ids.teamA, taskType: 'summarize', input });
    expect(summary.body.output).toContain('[EMAIL]');
    expect(summary.body.output).not.toContain('teste@example.com');
    const review = await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: 'const last = orders[orders.length];' });
    expect(review.body.output).toContain('.at(-1)');
    expect(await usedCents(ids.teamA)).toBe(6);
    const rows = await prisma.auditLog.findMany({ where: { teamId: ids.teamA } });
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/orders|visita|example.com/);
  });

  describe('audit trail', () => {
    const trail = (teamId: string) => prisma.auditLog.findMany({ where: { teamId }, orderBy: { createdAt: 'asc' } });

    it('should write a completed SUCCESS row with who, when, model, complexity, size and cost, and nothing of the content', async () => {
      const secret = 'a-synthetic-secret-in-the-prompt';
      await send(ana, { teamId: ids.teamA, taskType: 'summarize', input: secret });

      const [row] = await trail(ids.teamA);

      expect(row).toMatchObject({
        tenantId    : ids.tenantA,
        teamId      : ids.teamA,
        status      : 'SUCCESS',
        taskType    : 'summarize',
        model       : 'orbita-lite',
        complexity  : 1,
        inputLength : secret.length,
        costCents   : 3,
      });
      expect(row.completedAt).toBeInstanceOf(Date);
      expect(Math.abs(row.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
      expect(JSON.stringify(row)).not.toContain(secret);
    });

    it('should write the refused requests too, charging nothing', async () => {
      await setLimit(ids.teamA, 10);
      await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE });
      await send(ana, { teamId: ids.teamA2, taskType: 'classify', input: 'x' });

      expect((await trail(ids.teamA)).map((row) => [row.status, row.costCents])).toEqual([['BUDGET_EXCEEDED', 0]]);
      // The user is not in teamA2: no team, no model, and the id that was sent is not stored
      const denied = await prisma.auditLog.findMany({ where: { status: 'TEAM_ACCESS_DENIED' } });
      expect(denied).toHaveLength(1);
      expect(denied[0]).toMatchObject({ tenantId: ids.tenantA, teamId: null, model: null, complexity: null, costCents: 0 });
      expect(JSON.stringify(denied)).not.toContain(ids.teamA2);
    });

    it('should write BUDGET_NOT_CONFIGURED for a team without a budget', async () => {
      await prisma.teamMember.create({ data: { tenantId: ids.tenantA, teamId: ids.teamA2, userId: (await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } })).id } });

      await send(ana, { teamId: ids.teamA2, taskType: 'classify', input: 'x' });

      expect((await trail(ids.teamA2)).map((row) => [row.status, row.model, row.costCents])).toEqual([['BUDGET_NOT_CONFIGURED', 'orbita-lite', 0]]);
    });

    it('should complete the row as MODEL_TIMEOUT with cost 0 when the model does not answer, in the transaction that gives the budget back', async () => {
      const silent: ModelAdapter = {
        model             : 'orbita-lite',
        estimateCostCents : () => 3,
        complete          : () => new Promise<string>(() => undefined),
      };
      container.register(ModelAdapterService, { useValue: { get: () => silent } as unknown as ModelAdapterService });

      await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' });

      const [row] = await trail(ids.teamA);
      expect(row).toMatchObject({ status: 'MODEL_TIMEOUT', costCents: 0 });
      expect(row.completedAt).toBeInstanceOf(Date);
      expect(await usedCents(ids.teamA)).toBe(0);
    });

    it('should complete the row as MODEL_ERROR when the model fails', async () => {
      const failing: ModelAdapter = {
        model             : 'orbita-lite',
        estimateCostCents : () => 3,
        complete          : () => Promise.reject(new Error('model failed')),
      };
      container.register(ModelAdapterService, { useValue: { get: () => failing } as unknown as ModelAdapterService });

      const res = await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' });

      expect(res.status).toBe(500);
      expect((await trail(ids.teamA)).map((row) => [row.status, row.costCents])).toEqual([['MODEL_ERROR', 0]]);
      expect(await usedCents(ids.teamA)).toBe(0);
    });

    it('should write exactly one final row per request when many arrive at once, with the charged cost adding up to the usage', async () => {
      await setLimit(ids.teamA, 150);

      await Promise.all(Array.from({ length: 40 }, () => send(ana, { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE })));

      const rows = await trail(ids.teamA);
      expect(rows).toHaveLength(40);
      expect(rows.filter((row) => row.status === 'SUCCESS')).toHaveLength(10);
      expect(rows.filter((row) => row.status === 'BUDGET_EXCEEDED')).toHaveLength(30);
      expect(rows.some((row) => row.status === 'PENDING')).toBe(false);
      expect(rows.reduce((sum, row) => sum + row.costCents, 0)).toBe(await usedCents(ids.teamA));
    });
  });

  describe('team budgets', () => {
    const budgets = (accessToken: string | null) => {
      const call = request(app).get('/v1/api/ai/budgets').set('x-api-key', env.apiKey);
      return accessToken ? call.set('authorization', `Bearer ${accessToken}`) : call;
    };

    it('should answer the teams of the user with the limit, what was used and what is left', async () => {
      await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' });

      const res = await budgets(ana);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        items: [{ teamId: ids.teamA, teamName: 'Sales', limitCents: 1000, usedCents: 3, remainingCents: 997, warning: false }],
      });
    });

    it('should show a team that has not spent anything, and warn from 80%', async () => {
      expect((await budgets(ana)).body.items[0]).toMatchObject({ usedCents: 0, remainingCents: 1000, warning: false });

      await setLimit(ids.teamA, 15);
      await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE });

      expect((await budgets(ana)).body.items[0]).toMatchObject({ limitCents: 15, usedCents: 15, remainingCents: 0, warning: true });
    });

    it('should show a team without a budget with a null limit', async () => {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } });
      await prisma.teamMember.create({ data: { tenantId: ids.tenantA, teamId: ids.teamA2, userId: user.id } });

      const res = await budgets(ana);

      expect(res.body.items.map((item: any) => [item.teamName, item.limitCents])).toEqual([['Backend', null], ['Sales', 1000]]);
      expect(res.body.items[0]).toMatchObject({ remainingCents: null, warning: false });
    });

    it('should never show a team of another user or of another tenant, and nothing of what the others used', async () => {
      await send(bruno, { teamId: ids.teamB, taskType: 'classify', input: 'x' });

      const own = await budgets(ana);
      const brunos = await budgets(bruno);

      expect(own.body.items.map((item: any) => item.teamId)).toEqual([ids.teamA]);
      expect(own.body.items[0].usedCents).toBe(0);
      expect(brunos.body.items.map((item: any) => [item.teamId, item.usedCents])).toEqual([[ids.teamB, 3]]);
    });

    it('should start the month with nothing used, whatever the last month spent', async () => {
      const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1));
      await prisma.teamBudgetUsage.create({ data: { teamId: ids.teamA, periodStart: lastMonth, usedCents: 900 } });

      expect((await budgets(ana)).body.items[0]).toMatchObject({ usedCents: 0, remainingCents: 1000 });
    });

    it('should not charge, reserve or audit anything', async () => {
      await budgets(ana);

      expect(await prisma.teamBudgetUsage.count()).toBe(0);
      expect(await prisma.auditLog.count()).toBe(0);
    });

    it('should require the access token', async () => {
      expect((await budgets(null)).status).toBe(401);
    });
  });

  describe('budget', () => {
    it('should charge each request to the team and answer the budget', async () => {
      await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' });
      const res = await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE });

      expect(res.body.budget).toEqual({ limitCents: 1000, usedCents: 18, remainingCents: 982, warning: false });
      expect(await usedCents(ids.teamA)).toBe(18);
    });

    it('should warn from 80% of the limit and block the request that would pass it, charging nothing', async () => {
      // review-code of 1,000 characters: 15 cents. 15 x 4 = 60 of 70
      await setLimit(ids.teamA, 70);
      const body = { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE };

      const answers = [];
      for (let i = 0; i < 4; i++) answers.push(await send(ana, body));
      const blocked = await send(ana, body);

      expect(answers.map((res) => res.body.budget.warning)).toEqual([false, false, false, true]);
      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({ message: 'The remaining budget of the team is not enough for this request', code: 'BUDGET_EXCEEDED' });
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect(await usedCents(ids.teamA)).toBe(60);
      // A cheaper request still fits in what is left
      expect((await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' })).status).toBe(200);
    });

    describe('a request that costs more than what is left', () => {
      // 1,001 characters of review-code: advanced model, 10 + 2 x 5 = 20 cents
      const COSTS_20 = 'x'.repeat(1001);
      const costs20 = { teamId: '', taskType: 'review-code', input: COSTS_20 };
      const costs3 = { teamId: '', taskType: 'classify', input: 'x' };

      // Limit 60 cents, 49 already used this UTC month: 11 cents left
      async function useCents(teamId: string, limitCents: number, used: number) {
        await setLimit(teamId, limitCents);
        const now = new Date();
        await prisma.teamBudgetUsage.create({ data: { teamId, periodStart: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), usedCents: used } });
      }

      const lastRow = async (teamId: string) =>
        prisma.auditLog.findFirstOrThrow({ where: { teamId }, orderBy: { createdAt: 'desc' } });

      it('should refuse 20 cents with 11 left, keep the 49 used, and then accept 3 cents', async () => {
        await useCents(ids.teamA, 60, 49);

        const refused = await send(ana, { ...costs20, teamId: ids.teamA });

        expect(refused.status).toBe(429);
        expect(refused.body.code).toBe('BUDGET_EXCEEDED');
        expect(await usedCents(ids.teamA)).toBe(49);
        expect(await lastRow(ids.teamA)).toMatchObject({ status: 'BUDGET_EXCEEDED', costCents: 0 });

        const accepted = await send(ana, { ...costs3, teamId: ids.teamA });

        expect(accepted.status).toBe(200);
        expect(accepted.body.budget).toEqual({ limitCents: 60, usedCents: 52, remainingCents: 8, warning: true });
        expect(await usedCents(ids.teamA)).toBe(52);
      });

      it('should accept a request that costs exactly what is left, and refuse the next one with nothing left', async () => {
        await useCents(ids.teamA, 60, 57);

        const exact = await send(ana, { ...costs3, teamId: ids.teamA });

        expect(exact.status).toBe(200);
        expect(exact.body.budget).toEqual({ limitCents: 60, usedCents: 60, remainingCents: 0, warning: true });

        const next = await send(ana, { ...costs3, teamId: ids.teamA });

        expect(next.status).toBe(429);
        expect(next.body.code).toBe('BUDGET_EXCEEDED');
        expect(await usedCents(ids.teamA)).toBe(60);
        expect(await lastRow(ids.teamA)).toMatchObject({ status: 'BUDGET_EXCEEDED', costCents: 0 });
      });

      it('should refuse even the cheapest request when the budget is used up, charging nothing', async () => {
        await useCents(ids.teamA, 60, 60);

        const res = await send(ana, { ...costs3, teamId: ids.teamA });

        expect(res.status).toBe(429);
        expect(await usedCents(ids.teamA)).toBe(60);
      });

      it('should warn from 80% of the limit and not before', async () => {
        // 80% of 60 is 48: 44 + 3 = 47 is below it, 47 + 3 = 50 is above it
        await useCents(ids.teamA, 60, 44);

        const below = await send(ana, { ...costs3, teamId: ids.teamA });
        const above = await send(ana, { ...costs3, teamId: ids.teamA });

        expect(below.body.budget).toMatchObject({ usedCents: 47, warning: false });
        expect(above.body.budget).toMatchObject({ usedCents: 50, warning: true });
      });
    });

    it('should refuse the requests of a team without a budget', async () => {
      await prisma.teamMember.create({ data: { tenantId: ids.tenantA, teamId: ids.teamA2, userId: (await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } })).id } });

      const res = await send(ana, { teamId: ids.teamA2, taskType: 'classify', input: 'x' });

      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: 'The team has no budget', code: 'BUDGET_NOT_CONFIGURED' });
    });

    it('should release the reservation when the model does not answer in time', async () => {
      const silent: ModelAdapter = {
        model             : 'orbita-lite',
        estimateCostCents : () => 3,
        complete          : () => new Promise<string>(() => undefined),
      };
      container.register(ModelAdapterService, { useValue: { get: () => silent } as unknown as ModelAdapterService });

      const res = await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'x' });

      expect(res.status).toBe(504);
      expect(res.body.code).toBe('MODEL_TIMEOUT');
      expect(await usedCents(ids.teamA)).toBe(0);
    });

    it('should never pass the limit when many requests of the team arrive at once', async () => {
      // 15 cents each: 10 of the 40 requests fit in 150
      await setLimit(ids.teamA, 150);

      const results = await Promise.all(Array.from({ length: 40 }, () =>
        send(ana, { teamId: ids.teamA, taskType: 'review-code', input: LONG_CODE })));

      expect(results.filter((res) => res.status === 200)).toHaveLength(10);
      expect(results.filter((res) => res.status === 429)).toHaveLength(30);
      expect(await usedCents(ids.teamA)).toBe(150);
      expect(results.filter((res) => res.status === 200).map((res) => res.body.budget.usedCents).sort((a, b) => a - b))
        .toEqual([15, 30, 45, 60, 75, 90, 105, 120, 135, 150]);
    });
  });

  it('should send a simple request to the economic model and a demanding one to the advanced model', async () => {
    const simple = await send(ana, { teamId: ids.teamA, taskType: 'classify', input: 'Replace with a short text.' });
    const demanding = await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: 'a'.repeat(2500) });

    expect(simple.status).toBe(200);
    expect(simple.body).toMatchObject({ model: 'orbita-lite', complexity: 1, costCents: 3 });
    expect(demanding.status).toBe(200);
    expect(demanding.body).toMatchObject({ model: 'orbita-pro', complexity: 4, costCents: 25 });
    expect(demanding.body.reason).toBe('complexidade 4 >= 3: modelo avançado');
  });

  it('should answer the same for the same request, apart from the budget it used', async () => {
    const body = { teamId: ids.teamA, taskType: 'draft', input: 'Replace with a text.' };

    const { budget: firstBudget, ...first } = (await send(ana, body)).body;
    const { budget: secondBudget, ...second } = (await send(ana, body)).body;

    expect(second).toEqual(first);
    expect(secondBudget.usedCents).toBe(firstBudget.usedCents * 2);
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

  describe('an input made only of whitespace', () => {
    it.each([
      ['spaces', '   '],
      ['tabs', '\t\t'],
      ['line breaks', '\n\n'],
      ['a mix', ' \t\n \r\n '],
    ])('should answer 400 for %s, without charging, reserving, auditing or calling the model', async (_label, input) => {
      const get = vi.fn();
      container.register(ModelAdapterService, { useValue: { get } as unknown as ModelAdapterService });

      const res = await send(ana, { teamId: ids.teamA, taskType: 'summarize', input });

      expect(res.status).toBe(400);
      expect(res.body.issues).toEqual([expect.objectContaining({ path: 'input', code: 'custom' })]);
      expect(get).not.toHaveBeenCalled();
      expect(await prisma.teamBudgetUsage.count()).toBe(0);
      expect(await prisma.auditLog.count()).toBe(0);
    });

    it('should accept indented code and charge it by its original length', async () => {
      const code = `\n    ${'x'.repeat(1000)}\n`;

      const res = await send(ana, { teamId: ids.teamA, taskType: 'review-code', input: code });

      expect(res.status).toBe(200);
      // 1,006 characters: 2 started thousands, advanced model, 10 + 2 x 5
      expect(res.body).toMatchObject({ model: 'orbita-pro', costCents: 20 });
      expect(await prisma.auditLog.findFirstOrThrow()).toMatchObject({ inputLength: code.length });
    });
  });
});
