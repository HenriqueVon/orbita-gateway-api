import { inject, injectable } from 'tsyringe';
import { env } from '@config/env';
import { logger } from '@shared/logging/logger';
import { Forbidden, GatewayTimeoutError, NotFoundError, TooManyRequestsError } from '@shared/errors/app-error';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';
import { ITeamAccessRepository } from '../repositories/iteam-access.repository';
import { TEAM_ACCESS_REPOSITORY } from '../repositories/team-access.tokens';
import { ITeamBudgetRepository } from '../repositories/iteam-budget.repository';
import { TEAM_BUDGET_REPOSITORY } from '../repositories/team-budget.tokens';
import { ModelRouterService } from '../services/model-router.service';
import { ModelAdapter, ModelAdapterService } from '../services/model-adapter.service';
import { monthStartUtc, secondsUntilNextMonthUtc } from '../budget-period';
import { AiRequestResponseDto, CreateAiRequestDto } from '../dtos';

// The response warns from this share of the monthly limit on
export const BUDGET_WARNING_PERCENT = 80;

class AdapterTimeoutError extends Error {}

@injectable()
export class CreateAiRequestUseCase {
  constructor(
    @inject(TEAM_ACCESS_REPOSITORY)
    private readonly teamAccessRepository: ITeamAccessRepository,
    @inject(TEAM_BUDGET_REPOSITORY)
    private readonly teamBudgetRepository: ITeamBudgetRepository,
    @inject(ModelRouterService)
    private readonly modelRouter: ModelRouterService,
    @inject(ModelAdapterService)
    private readonly modelAdapters: ModelAdapterService,
  ) {}

  async execute(user: AuthenticatedUser, dto: CreateAiRequestDto): Promise<AiRequestResponseDto> {
    // The same answer for a team that does not exist, one of another tenant and one the user is not in:
    // the caller cannot learn which teams exist
    const isMember = await this.teamAccessRepository.isMember(user.userId, dto.teamId, user.tenantId);
    if (!isMember) {
      throw new NotFoundError('Team not found');
    }

    const { model, complexity, reason } = this.modelRouter.route(dto.taskType, dto.input);
    const adapter = this.modelAdapters.get(model);
    const costCents = adapter.estimateCostCents(dto.input.length);

    // The budget is reserved before the call, and the call runs outside any transaction or lock
    const now = new Date();
    const periodStart = monthStartUtc(now);

    const limitCents = await this.teamBudgetRepository.findLimit(dto.teamId);
    if (limitCents === null) {
      throw new Forbidden('The team has no budget', 'BUDGET_NOT_CONFIGURED');
    }

    const reservation = await this.teamBudgetRepository.reserve(dto.teamId, periodStart, costCents);
    if (!reservation) {
      throw new TooManyRequestsError(secondsUntilNextMonthUtc(now), 'The monthly budget of the team is exhausted', 'BUDGET_EXCEEDED');
    }

    const output = await this.complete(adapter, dto, periodStart, costCents);

    return {
      teamId   : dto.teamId,
      taskType : dto.taskType,
      model,
      complexity,
      reason,
      costCents,
      output,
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
  private async complete(adapter: ModelAdapter, dto: CreateAiRequestDto, periodStart: Date, costCents: number): Promise<string> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new AdapterTimeoutError()), env.routing.adapterTimeoutMs);
    });

    try {
      return await Promise.race([adapter.complete({ taskType: dto.taskType, inputLength: dto.input.length }), timeout]);
    } catch (error) {
      await this.teamBudgetRepository.release(dto.teamId, periodStart, costCents);
      logger.warn('model_call_failed', { model: adapter.model, timeout: error instanceof AdapterTimeoutError, releasedCents: costCents });

      if (error instanceof AdapterTimeoutError) {
        throw new GatewayTimeoutError('The model did not answer in time', 'MODEL_TIMEOUT');
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}
