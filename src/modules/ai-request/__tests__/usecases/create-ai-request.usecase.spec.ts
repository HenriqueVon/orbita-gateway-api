import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CreateAiRequestUseCase } from '../../usecases/create-ai-request.usecase';
import { ModelRouterService } from '../../services/model-router.service';
import { ModelAdapterService, type ModelAdapter } from '../../services/model-adapter.service';
import { PiiMaskingService } from '../../services/pii-masking.service';
import type { ITeamAccessRepository } from '../../repositories/iteam-access.repository';
import type { ITeamBudgetRepository } from '../../repositories/iteam-budget.repository';
import type { IAuditLogWriter } from '@modules/audit/repositories/iaudit-log.repository';
import type { ITransactionRunner, Transaction } from '@shared/database/transaction';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';

const user: AuthenticatedUser = { userId: 'user-1', tenantId: 'tenant-1', role: 'MEMBER', sessionId: 'session-1' };
const reviewCode = { teamId: 'team-1', taskType: 'review-code' as const, input: 'a'.repeat(1500) };

describe('CreateAiRequestUseCase', () => {
  let teamAccess: ITeamAccessRepository;
  let budgets: ITeamBudgetRepository;
  let auditLogs: IAuditLogWriter;
  let transactions: ITransactionRunner;
  const tx = { tx: true } as unknown as Transaction;
  let adapters: ModelAdapterService;
  let sut: CreateAiRequestUseCase;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    teamAccess = { isMember: vi.fn().mockResolvedValue(true) } as unknown as ITeamAccessRepository;
    budgets = {
      findLimit : vi.fn().mockResolvedValue(500),
      reserve   : vi.fn().mockResolvedValue({ limitCents: 500, usedCents: 120 }),
      release   : vi.fn(),
    } as unknown as ITeamBudgetRepository;
    auditLogs = { create: vi.fn().mockResolvedValue('audit-1'), complete: vi.fn() } as unknown as IAuditLogWriter;
    transactions = { run: vi.fn((work) => work(tx)) } as unknown as ITransactionRunner;
    adapters = new ModelAdapterService();
    sut = new CreateAiRequestUseCase(teamAccess, budgets, auditLogs, transactions, new ModelRouterService(), adapters, new PiiMaskingService());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should reserve the cost in the UTC month and answer the model, the reason, the cost and the budget', async () => {
    const result = await sut.execute(user, reviewCode);

    expect(teamAccess.isMember).toHaveBeenCalledWith('user-1', 'team-1', 'tenant-1');
    expect(budgets.reserve).toHaveBeenCalledWith('team-1', new Date('2026-12-01T00:00:00Z'), 20, tx);
    // The row is written PENDING in the transaction of the reservation, and completed after the model answers
    expect(auditLogs.create).toHaveBeenCalledWith({
      tenantId    : 'tenant-1',
      teamId      : 'team-1',
      userId      : 'user-1',
      status      : 'PENDING',
      taskType    : 'review-code',
      model       : 'orbita-pro',
      complexity  : 3,
      inputLength : 1500,
      costCents   : 20,
    }, tx);
    expect(auditLogs.complete).toHaveBeenCalledWith('audit-1', { status: 'SUCCESS', costCents: 20 });
    expect(result).toEqual({
      teamId     : 'team-1',
      taskType   : 'review-code',
      model      : 'orbita-pro',
      complexity : 3,
      reason     : 'complexidade 3 >= 3: modelo avançado',
      costCents  : 20,
      output     : '[orbita-pro] Resposta simulada para uma tarefa de revisão de código com 1500 caracteres.',
      masked     : { cpf: 0, email: 0 },
      budget     : { limitCents: 500, usedCents: 120, remainingCents: 380, warning: false },
    });
  });

  it('should send the model the input with its CPFs and e-mails masked, and route and charge on the input as sent', async () => {
    // Synthetic values only
    const input = 'Cliente pessoa.exemplo@example.com, CPF 000.000.000-00, pediu a segunda via do boleto.';
    const complete = vi.spyOn(adapters.get('orbita-lite'), 'complete');

    const result = await sut.execute(user, { teamId: 'team-1', taskType: 'summarize', input });

    expect(complete).toHaveBeenCalledTimes(1);
    const received = complete.mock.calls[0][0];
    expect(received).toEqual({ taskType: 'summarize', input: 'Cliente [EMAIL], CPF [CPF], pediu a segunda via do boleto.' });
    expect(received.input).not.toContain('000.000.000-00');
    expect(received.input).not.toContain('example.com');
    expect(result.masked).toEqual({ cpf: 1, email: 1 });
    // The cost and the size in the audit trail are those of the input as the user sent it
    expect(budgets.reserve).toHaveBeenCalledWith('team-1', new Date('2026-12-01T00:00:00Z'), 3, tx);
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING', inputLength: input.length }), tx);
  });

  it.each([
    [399, false],
    [400, true],
    [500, true],
  ])('should warn from 80%% of the limit: %i of 500 used -> %s', async (usedCents, warning) => {
    (budgets.reserve as any).mockResolvedValue({ limitCents: 500, usedCents });

    expect((await sut.execute(user, reviewCode)).budget.warning).toBe(warning);
  });

  it('should answer 404 for a team the user is not in, before reserving anything', async () => {
    (teamAccess.isMember as any).mockResolvedValue(false);

    await expect(sut.execute(user, reviewCode)).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
    expect(budgets.reserve).not.toHaveBeenCalled();
    // The id the caller sent is not stored
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({ teamId: null, status: 'TEAM_ACCESS_DENIED', model: null, complexity: null, costCents: 0 }));
    expect(JSON.stringify((auditLogs.create as any).mock.calls)).not.toContain('team-1');
  });

  it('should refuse a team without a budget with 403 BUDGET_NOT_CONFIGURED', async () => {
    (budgets.findLimit as any).mockResolvedValue(null);

    await expect(sut.execute(user, reviewCode)).rejects.toMatchObject({ statusCode: 403, code: 'BUDGET_NOT_CONFIGURED' });
    expect(budgets.reserve).not.toHaveBeenCalled();
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'team-1', status: 'BUDGET_NOT_CONFIGURED', model: 'orbita-pro', costCents: 0 }));
  });

  it('should refuse an exhausted budget with 429 BUDGET_EXCEEDED and the seconds until the next UTC month', async () => {
    (budgets.reserve as any).mockResolvedValue(null);
    const complete = vi.spyOn(adapters.get('orbita-pro'), 'complete');

    const error = await sut.execute(user, reviewCode).catch((e) => e);

    expect(error).toMatchObject({ statusCode: 429, code: 'BUDGET_EXCEEDED' });
    // From 2026-12-14T15:00Z to 2027-01-01T00:00Z
    expect(error.retryAfterSeconds).toBe(17 * 86400 + 9 * 3600);
    expect(complete).not.toHaveBeenCalled();
    // The refusal is written final, in the same transaction as the attempt to reserve, and nothing is completed
    expect(auditLogs.create).toHaveBeenCalledTimes(1);
    expect(auditLogs.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'BUDGET_EXCEEDED', costCents: 0 }), tx);
    expect(auditLogs.complete).not.toHaveBeenCalled();
  });

  it('should release the reservation and answer 504 MODEL_TIMEOUT when the model does not answer in time', async () => {
    const silent: ModelAdapter = {
      model             : 'orbita-pro',
      estimateCostCents : () => 20,
      complete          : () => new Promise<string>(() => undefined),
    };
    vi.spyOn(adapters, 'get').mockReturnValue(silent);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });

    const pending = sut.execute(user, reviewCode).catch((e) => e);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await pending).toMatchObject({ statusCode: 504, code: 'MODEL_TIMEOUT' });
    expect(budgets.release).toHaveBeenCalledWith('team-1', new Date('2026-12-01T00:00:00Z'), 20, tx);
    expect(auditLogs.complete).toHaveBeenCalledWith('audit-1', { status: 'MODEL_TIMEOUT', costCents: 0 }, tx);
  });

  it('should release the reservation and rethrow when the model fails', async () => {
    const failing: ModelAdapter = {
      model             : 'orbita-pro',
      estimateCostCents : () => 20,
      complete          : () => Promise.reject(new Error('model failed')),
    };
    vi.spyOn(adapters, 'get').mockReturnValue(failing);

    await expect(sut.execute(user, reviewCode)).rejects.toThrow('model failed');
    expect(budgets.release).toHaveBeenCalledWith('team-1', new Date('2026-12-01T00:00:00Z'), 20, tx);
    expect(auditLogs.complete).toHaveBeenCalledWith('audit-1', { status: 'MODEL_ERROR', costCents: 0 }, tx);
  });
});
