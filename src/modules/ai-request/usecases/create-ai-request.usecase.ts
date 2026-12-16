import { inject, injectable } from 'tsyringe';
import { env } from '@config/env';
import { logger } from '@shared/logging/logger';
import { Forbidden, GatewayTimeoutError, NotFoundError, TooManyRequestsError } from '@shared/errors/app-error';
import { ITransactionRunner, TRANSACTION_RUNNER } from '@shared/database/transaction';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';
import { IAuditLogWriter, NewAuditLog } from '@modules/audit/repositories/iaudit-log.repository';
import { AUDIT_LOG_REPOSITORY } from '@modules/audit/repositories/audit-log.tokens';
import { ITeamAccessRepository } from '../repositories/iteam-access.repository';
import { TEAM_ACCESS_REPOSITORY } from '../repositories/team-access.tokens';
import { ITeamBudgetRepository } from '../repositories/iteam-budget.repository';
import { TEAM_BUDGET_REPOSITORY } from '../repositories/team-budget.tokens';
import { ModelRouterService } from '../services/model-router.service';
import { ModelAdapter, ModelAdapterService } from '../services/model-adapter.service';
import { PiiMaskingService } from '../services/pii-masking.service';
import { monthStartUtc, secondsUntilNextMonthUtc } from '../budget-period';
import { AiRequestResponseDto, CreateAiRequestDto } from '../dtos';

// The response warns from this share of the monthly limit on
export const BUDGET_WARNING_PERCENT = 80;

class AdapterTimeoutError extends Error {}

// Every request leaves a row in the audit trail (ADR 0009). A request that reaches the model takes two steps:
// 1. One transaction reserves the budget and writes the row as PENDING, so a reservation never exists without
//    its row. The transaction ends before the model is called.
// 2. When the model answers, the row is completed; when it fails, one transaction gives the reservation
//    back and completes the row. A process that stops in between leaves a PENDING row.
// Any other outcome (team not found, no budget, budget exceeded) is written final.
// The model receives the input with its CPFs and e-mails masked (ADR 0010). The route and the cost are decided on the
// input as the user sent it, so the masking never moves a request to another model.
@injectable()
export class CreateAiRequestUseCase {
  constructor(
    @inject(TEAM_ACCESS_REPOSITORY)
    private readonly teamAccessRepository: ITeamAccessRepository,
    @inject(TEAM_BUDGET_REPOSITORY)
    private readonly teamBudgetRepository: ITeamBudgetRepository,
    @inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLogs: IAuditLogWriter,
    @inject(TRANSACTION_RUNNER)
    private readonly transactions: ITransactionRunner,
    @inject(ModelRouterService)
    private readonly modelRouter: ModelRouterService,
    @inject(ModelAdapterService)
    private readonly modelAdapters: ModelAdapterService,
    @inject(PiiMaskingService)
    private readonly piiMasking: PiiMaskingService,
  ) {}

  async execute(user: AuthenticatedUser, dto: CreateAiRequestDto): Promise<AiRequestResponseDto> {
    const base = { tenantId: user.tenantId, userId: user.userId, taskType: dto.taskType, inputLength: dto.input.length };

    // The same answer for a team that does not exist, one of another tenant and one the user is not in:
    // the caller cannot learn which teams exist. The id it sent is not stored, only that it was refused.
    const isMember = await this.teamAccessRepository.isMember(user.userId, dto.teamId, user.tenantId);
    if (!isMember) {
      await this.auditLogs.create({ ...base, teamId: null, status: 'TEAM_ACCESS_DENIED', model: null, complexity: null, costCents: 0 });
      throw new NotFoundError('Team not found');
    }

    const { model, complexity, reason } = this.modelRouter.route(dto.taskType, dto.input);
    const adapter = this.modelAdapters.get(model);
    const costCents = adapter.estimateCostCents(dto.input.length);
    const routed: NewAuditLog = { ...base, teamId: dto.teamId, status: 'PENDING', model, complexity, costCents };

    const now = new Date();
    const periodStart = monthStartUtc(now);

    const limitCents = await this.teamBudgetRepository.findLimit(dto.teamId);
    if (limitCents === null) {
      await this.auditLogs.create({ ...routed, status: 'BUDGET_NOT_CONFIGURED', costCents: 0 });
      throw new Forbidden('The team has no budget', 'BUDGET_NOT_CONFIGURED');
    }

    // Step 1: reserve and write the row in one transaction, without calling the model inside it
    const started = await this.transactions.run(async (tx) => {
      const reservation = await this.teamBudgetRepository.reserve(dto.teamId, periodStart, costCents, tx);
      if (!reservation) {
        await this.auditLogs.create({ ...routed, status: 'BUDGET_EXCEEDED', costCents: 0 }, tx);
        return null;
      }

      return { reservation, auditLogId: await this.auditLogs.create(routed, tx) };
    });

    if (!started) {
      throw new TooManyRequestsError(secondsUntilNextMonthUtc(now), 'The remaining budget of the team is not enough for this request', 'BUDGET_EXCEEDED');
    }

    // Step 2: call the model with the masked input, then complete the row
    const { text: maskedInput, masked } = this.piiMasking.mask(dto.input);
    const output = await this.complete(adapter, dto, maskedInput, periodStart, costCents, started.auditLogId);
    await this.auditLogs.complete(started.auditLogId, { status: 'SUCCESS', costCents });

    const { reservation } = started;
    return {
      teamId   : dto.teamId,
      taskType : dto.taskType,
      model,
      complexity,
      reason,
      costCents,
      output,
      masked,
      budget   : {
        limitCents     : reservation.limitCents,
        usedCents      : reservation.usedCents,
        remainingCents : reservation.limitCents - reservation.usedCents,
        warning        : reservation.usedCents * 100 >= reservation.limitCents * BUDGET_WARNING_PERCENT,
      },
    };
  }

  // A simulated model charges nothing for a call that failed, so its reservation goes back. A real provider
  // may charge for a call that timed out: it needs a reconciliation rule before it replaces the simulation.
  private async complete(
    adapter: ModelAdapter, dto: CreateAiRequestDto, maskedInput: string, periodStart: Date, costCents: number, auditLogId: string,
  ): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new AdapterTimeoutError()), env.routing.adapterTimeoutMs);
    });

    try {
      return await Promise.race([adapter.complete({ taskType: dto.taskType, input: maskedInput }), timeout]);
    } catch (error) {
      const timedOut = error instanceof AdapterTimeoutError;

      await this.transactions.run(async (tx) => {
        await this.teamBudgetRepository.release(dto.teamId, periodStart, costCents, tx);
        await this.auditLogs.complete(auditLogId, { status: timedOut ? 'MODEL_TIMEOUT' : 'MODEL_ERROR', costCents: 0 }, tx);
      });
      logger.warn('model_call_failed', { model: adapter.model, timeout: timedOut, releasedCents: costCents });

      if (timedOut) {
        throw new GatewayTimeoutError('The model did not answer in time', 'MODEL_TIMEOUT');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
