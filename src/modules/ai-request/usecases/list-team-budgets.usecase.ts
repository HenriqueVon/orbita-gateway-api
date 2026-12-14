import { inject, injectable } from 'tsyringe';
import type { AuthenticatedUser } from '@shared/types/authenticated-user';
import { ITeamBudgetRepository } from '../repositories/iteam-budget.repository';
import { TEAM_BUDGET_REPOSITORY } from '../repositories/team-budget.tokens';
import { monthStartUtc } from '../budget-period';
import { TeamBudgetsResponseDto } from '../dtos';
import { BUDGET_WARNING_PERCENT } from './create-ai-request.usecase';

// What each team of the user has spent this month, so a screen can show the balance before the first request.
// It only reads: it reserves nothing and writes nothing to the audit trail.
@injectable()
export class ListTeamBudgetsUseCase {
  constructor(
    @inject(TEAM_BUDGET_REPOSITORY)
    private readonly teamBudgetRepository: ITeamBudgetRepository,
  ) {}

  async execute(user: AuthenticatedUser): Promise<TeamBudgetsResponseDto> {
    const teams = await this.teamBudgetRepository.findForUser(user.userId, user.tenantId, monthStartUtc(new Date()));

    return {
      items: teams.map((team) => ({
        teamId         : team.teamId,
        teamName       : team.teamName,
        limitCents     : team.monthlyLimitCents,
        usedCents      : team.usedCents,
        remainingCents : team.monthlyLimitCents === null ? null : team.monthlyLimitCents - team.usedCents,
        warning        : team.monthlyLimitCents !== null && team.usedCents * 100 >= team.monthlyLimitCents * BUDGET_WARNING_PERCENT,
      })),
    };
  }
}
